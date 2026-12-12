import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { BADGE_TYPES } from '@/lib/game/badges';
import type { ParsedCommand } from '@/lib/parser/parse';

import { resourceOf } from './get';
import { KUBE_SYSTEM } from './kube-system';

import type { CommandResult, ListPanel, PanelTarget, Selection } from './types';

/**
 * What a command does to the panel and the scene (inventory §1, "Effect"), apart from its output.
 * Pure, so the runner in `state/run.ts` only applies it. Undefined changes nothing: errors, `-o yaml`
 * and `-o name`, the kube-system namespace, and commands with no panel of their own.
 */

export interface PanelEffect {
  selection: Selection | undefined;
  /** Undefined is the about view. */
  panel: PanelTarget | undefined;
  /** The skill the scene lights up, or whether to keep or clear the one lit now. */
  filter: { skill: string } | 'keep' | 'clear';
}

/** `get <resource>` to the list it opens. */
const LISTS: Record<string, ListPanel> = {
  nodes: 'experience',
  experience: 'experience',
  pods: 'projects',
  projects: 'projects',
  certificates: 'certificates',
  achievements: 'achievements',
  events: 'updates',
};

/** Lists that clear the skill filter (inventory §1); the rest keep it. A describe clears it too. */
const CLEARS: ListPanel[] = ['projects', 'skills'];

const show = (
  panel: PanelTarget | undefined,
  selection?: Selection,
  filter: PanelEffect['filter'] = 'clear',
): PanelEffect => ({ selection, panel, filter });

const showList = (list: ListPanel, selection?: Selection): PanelEffect =>
  show({ kind: list }, selection, CLEARS.includes(list) ? 'clear' : 'keep');

function getEffect(cmd: ParsedCommand, snapshot: ClusterSnapshot | undefined): PanelEffect | undefined {
  // `get badges` answers only with `chaosMode`; without it, it's an error and never gets here.
  if (BADGE_TYPES.has((cmd.args[0] ?? '').toLowerCase())) return showList('badges');
  const plural = resourceOf(cmd.args[0] ?? '');
  const list = plural === undefined ? undefined : LISTS[plural];
  const { n: namespace, o: output, l: selector } = cmd.flags;
  if (list === undefined || namespace === KUBE_SYSTEM || output === 'yaml' || output === 'name') {
    return undefined;
  }
  if (typeof selector === 'string' && list === 'projects') {
    const [key, value = ''] = selector.split('=');
    if (key !== 'skill') return undefined;
    const skill = value.toLowerCase();
    return { selection: undefined, panel: { kind: 'skill', name: skill }, filter: { skill } };
  }
  if (list === 'certificates') {
    const first = snapshot?.certifications[0];
    return showList(list, first && { kind: 'certificate', name: first.id });
  }
  return showList(list);
}

export function panelEffect(
  cmd: ParsedCommand,
  result: CommandResult,
  snapshot: ClusterSnapshot | undefined,
): PanelEffect | undefined {
  // Inside a pod (#107): the view the interior chunk built, with the pod selected; errors and `help`
  // keep the panel. `exit` shows the pod it left, as the concept does.
  if (result.pod !== undefined) {
    const { view } = result;
    return view && show({ kind: 'interior', view }, { kind: 'pod', name: view.pod });
  }
  if (result.left !== undefined) {
    const pod: Selection = { kind: 'pod', name: result.left };
    return show(pod, pod);
  }
  if (result.kind === 'detail') {
    const { target } = result;
    if (target.kind !== 'achievement') return show(target, target);
    const node = snapshot?.achievements.find((item) => item.id === target.name)?.node;
    return show(target, node === undefined ? undefined : { kind: 'node', name: node });
  }
  if (result.kind === 'lines' && result.about) return show(undefined);
  // A game command (Stage 6) opens what its sequence selects first: the pod `delete pod` takes down.
  const first = result.game?.[0];
  if (first?.kind === 'select' && first.selection) return show(first.selection, first.selection);
  // `No resources found` is a `lines` result: a selector with no match still opens its view.
  if (result.kind !== 'table' && result.kind !== 'lines') return undefined;
  if (cmd.verb === 'top') return showList('skills');
  if (cmd.verb === 'logs') return showList('updates');
  if (cmd.verb === 'get') return getEffect(cmd, snapshot);
  return undefined;
}
