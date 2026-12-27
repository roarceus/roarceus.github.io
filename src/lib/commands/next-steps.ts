import type { CommandChip } from '@/config/chips';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { breakablePods, failingPods } from '@/lib/game/health';
import { parse, wordsOf } from '@/lib/parser/parse';

import { splitTypeName } from './format';
import { enterable } from './pod-objects';
import { selectorRun } from './top';

import type { CommandContext, CommandResult, InteriorView, PanelTarget } from './types';

/** The terminal's `Next` (#361): up to three commands that go on from the last result, and four inside a pod. */

export type NextStep = Pick<CommandChip, 'label' | 'command'>;

const MOST = 3;

/** The harbor's own buttons, by their names. */
type Chips = (...labels: string[]) => NextStep[];

type Project = ClusterSnapshot['projects'][number];

const lookAt = (project: Project | undefined): NextStep[] =>
  project ? [{ label: `Look at ${project.name}`, command: `describe pod ${project.slug}` }] : [];

/** What to do with one project; a copy goes by its original. */
function withProject(name: string, snapshot: ClusterSnapshot): NextStep[] {
  const found = snapshot.projects.find(({ slug }) => slug === name);
  const slug = found?.cloneOf ?? name;
  const node = snapshot.projects.find((project) => project.slug === slug)?.node;
  if (node === undefined) return [];
  const step = { label: 'Step inside it', command: `exec -it ${slug} -- sh` };
  if (snapshot.nodes.find((each) => each.name === node)?.cordoned) return [step];
  const more = snapshot.projects.some(({ cloneOf }) => cloneOf === slug);
  return [
    step,
    more
      ? { label: 'Run 1 copy', command: `scale deploy/${slug} --replicas=1` }
      : { label: 'Run 3 copies', command: `scale deploy/${slug} --replicas=3` },
    { label: 'Delete it', command: `delete pod ${slug}` },
  ];
}

/** Projects with the highest rated skill that one of them uses. */
function withTopSkill({ projects, skills }: ClusterSnapshot): NextStep[] {
  const used = new Set(projects.flatMap(({ tech }) => tech.map((name) => name.toLowerCase())));
  const [top] = skills
    .flatMap(({ items }) => items)
    .filter(({ name }) => used.has(name.toLowerCase()))
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0));
  return top ? [{ label: `Projects with ${top.name}`, command: wordsOf(selectorRun(top.name)) }] : [];
}

type Part = InteriorView['part'];

/** Inside a pod: the next two things in the room after the one that is `open`, round and round, and the ways out. */
function inRoom(pod: string, open: Part | undefined, breaking: NextStep[]): NextStep[] {
  const room: (NextStep & { part: Part })[] = [
    { part: 'configmap', label: 'ConfigMap', command: `get configmap ${pod}-config -o yaml` },
    { part: 'decoded', label: 'Read the secret', command: `decode ${pod}` },
    { part: 'service', label: 'Service', command: `describe svc ${pod}` },
    { part: 'events', label: 'Events', command: `get events --for pod/${pod}` },
    { part: 'container', label: 'Container', command: `describe pod ${pod}` },
  ];
  // The secret before it's read comes just before reading it. With nothing open it starts over, as `findIndex` is -1.
  const at = open === 'secret' ? 0 : room.findIndex(({ part }) => part === open);
  return [
    ...[...room, ...room].slice(at + 1, at + 3).map(({ label, command }) => ({ label, command })),
    ...breaking,
    { label: 'Leave', command: 'exit' },
  ];
}

/** While pods fail: heal them all, and then the one that is `open` or the way to one. They come in the harbor's order. */
function whileBroken(failing: string[], open: string | undefined, snapshot: ClusterSnapshot, chips: Chips) {
  const heal = chips('Self-heal');
  const at = failing.findIndex((slug) => slug === open);
  if (at >= 0 && failing.length === 1) return [...heal, ...chips('Break something', 'Projects')];
  const command = `describe pod ${failing[(at + 1) % failing.length] ?? ''}`;
  if (at < 0) {
    const label = failing.length === 1 ? 'Look at the broken pod' : 'Look at a broken pod';
    return [...heal, { label, command }, ...chips('Break something')];
  }
  const project = snapshot.projects.find(({ slug }) => slug === open);
  return [
    ...heal,
    { label: 'Fix it', command: `rollout restart deploy/${project?.cloneOf ?? open ?? ''}` },
    { label: 'Look at another broken pod', command },
  ];
}

const SECTIONS = ['Certifications', 'Achievements', 'Updates'];
const others = (chips: Chips, section: string) =>
  chips(...SECTIONS.filter((label) => label !== section), 'Projects');

function after(input: string, result: CommandResult, snapshot: ClusterSnapshot, chips: Chips): NextStep[] {
  const parsed = parse(input);
  if (!parsed.ok || result.kind === 'error') return [];
  const { verb = '', args, flags } = parsed.command;
  const [type = '', name] = splitTypeName(args);
  if (/^(scale|delete)$|^rollout$/.test(verb)) {
    const target = args.at(-1)?.replace(/^\w+\//, '') ?? '';
    return withProject(target, snapshot);
  }
  if (verb === 'top') return [...withTopSkill(snapshot), ...chips('Projects', 'Certifications')];
  if (verb === 'logs' || /^(ev|updates)/i.test(type)) return others(chips, 'Updates');
  if (/^cert/i.test(type)) return others(chips, 'Certifications');
  if (/^(ach|awards)/i.test(type)) return others(chips, 'Achievements');
  if (/^(no|nodes?|exp.*)$/i.test(type)) {
    const there = snapshot.projects.find(({ node }) => node !== undefined && (!name || node === name));
    return [...lookAt(there), ...chips('Projects', 'Skills')];
  }
  if (/^(po|pods?|projects?|deploy.*)$/i.test(type)) {
    if (name !== undefined) return withProject(name, snapshot);
    const skill = typeof flags.l === 'string' ? flags.l.replace(/^skill=/i, '').toLowerCase() : undefined;
    const [first] = snapshot.projects.filter(
      ({ tech }) => skill === undefined || tech.some((each) => each.toLowerCase() === skill),
    );
    return [
      ...(result.kind === 'table' && result.rows.length > 0 ? lookAt(first) : []),
      ...(skill === undefined
        ? chips('Step inside a pod', 'Break something')
        : chips('Projects', 'Certifications')),
    ];
  }
  return [];
}

/**
 * Up to three steps after `last`, the newest command with its result, or for the start without one. The `buttons` come
 * from the page: imported here, they would join the config chunk that every page loads. `shown` is what the details
 * show.
 */
export function nextSteps(
  last: { input: string; result: CommandResult } | undefined,
  ctx: CommandContext,
  buttons: readonly CommandChip[],
  shown?: PanelTarget,
): NextStep[] {
  const chips: Chips = (...labels) =>
    labels.flatMap((label) =>
      buttons.filter((chip) => chip.label === label).map(({ command }) => ({ label, command })),
    );
  const { snapshot, pod } = ctx;
  const failing = snapshot ? failingPods(snapshot) : [];
  const canBreak = !snapshot || breakablePods(snapshot).length > 0;
  const part = shown?.kind === 'interior' ? shown.view.part : undefined;
  if (pod !== undefined) return inRoom(pod, part, canBreak ? chips('Break something') : []);
  let steps: NextStep[] = [];
  if (snapshot && failing.length > 0) {
    steps = whileBroken(failing, shown?.kind === 'pod' ? shown.name : undefined, snapshot, chips);
  } else if (last && snapshot) steps = after(last.input, last.result, snapshot, chips);
  // Never what just ran, but breaking goes on: each run breaks another.
  const ran = last && wordsOf(last.input);
  const more = failing.length > 0 && ran === 'chaos start';
  const found: NextStep[] = [];
  // The start's fill what is left.
  for (const step of [
    ...steps,
    ...chips('Projects', 'Step inside a pod', 'Break something', 'Skills', 'About'),
  ]) {
    const again = found.some(
      ({ command }) =>
        command === step.command || (command.startsWith('exec ') && step.command.startsWith('exec ')),
    );
    const works =
      (canBreak || step.command !== 'chaos start') &&
      (!step.command.startsWith('exec ') || !snapshot || enterable(ctx).length > 0);
    if (!again && works && (more || step.command !== ran)) found.push(step);
  }
  return found.slice(0, MOST);
}
