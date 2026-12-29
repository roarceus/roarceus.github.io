import { atom } from 'nanostores';

import { BOOTH_NODE } from '@/lib/commands/booth';
import { panelEffect, type PanelEffect } from '@/lib/commands/effects';
import { commandFor, execute } from '@/lib/commands/run';
import type { CommandContext, CommandResult, Line, Selection } from '@/lib/commands/types';
import { resetsBadges, seenKey } from '@/lib/game/badges';
import { parse, type ParsedCommand } from '@/lib/parser/parse';
import type { SceneRequest } from '@/lib/scene/packets';
import { onDesk } from '@/lib/utils/screen';

import { $booth, leaveBooth } from './booth';
import { $liveSnapshot, GAME_VERBS, gameGeneration, play, sequenceDone } from './game';
import { $panel, $panelOpen, closePanel, sameTarget, type From } from './panel';
import { progress, recordRun, resetProgress } from './progress';
import { reloadInto } from './reload';
import { $homeView, $insidePod, $sceneFilter } from './scene';
import { $selection } from './selection';
import { $snapshot, snapshotSettled } from './snapshot-loader';
import {
  $terminal,
  $terminalOpen,
  announce,
  appendEntry as append,
  newEntryId,
  summarize,
  type Entry,
  type RunSource,
} from './terminal';

/**
 * The one path for running a command (design doc stage-3 §5.3): typing, chips, table names, and `?run=`
 * all call `runCommand`, and nothing else runs commands.
 */

/**
 * Counts a run as a GoatCounter event (design §8): verb and resource only. The module loads on the
 * first run, so the island holds just this loader.
 */
function countRun(command: ParsedCommand | undefined): void {
  void import('@/lib/analytics/events')
    .then(({ countCommand }) => {
      countCommand(command, command !== undefined);
    })
    .catch(() => undefined);
}

let context: Pick<CommandContext, 'build' | 'base'> = { build: { version: '', commit: '' }, base: '/' };

/** Set once by the page: the build info and base path every run uses. */
export function setRunContext(next: Pick<CommandContext, 'build' | 'base'>): void {
  context = next;
}

/**
 * The newest command or contact message, for the 3D scene's packets: `lib/scene/packets.ts` decides
 * where they go, if anywhere. Parse errors, unknown verbs, blank lines, `clear`, Ctrl+C, and the page's
 * seeded result never set it. A new object every run, so the same command twice fires twice.
 */
export const $lastRun = atom<{ id: number; request: SceneRequest } | undefined>(undefined);

/** Empties the output (history stays, as in a shell) and goes back to the about panel. */
export function clearTerminal(): void {
  $terminal.setKey('entries', []);
  $terminal.setKey('announcement', '');
  $sceneFilter.set(undefined);
  closePanel();
}

const askHome = () => {
  $homeView.set($homeView.get() + 1);
};

/** What a command runs with right now, and what the prompt's suggestions go by (#361). */
export const runContext = (): CommandContext => ({
  ...context,
  snapshot: $liveSnapshot.get(),
  now: new Date(),
  // Tab and the list know what is inside the pod you stepped into (#279).
  pod: $insidePod.get(),
});

let leaving: Promise<void> | undefined;

/**
 * Leaves the pod the terminal is in, as `exit` does (Esc, the phone's Leave button; #107). Once: a second
 * press while that `exit` waits in the queue would find no pod and print an error.
 */
export function leavePod(): Promise<void> {
  leaving ??= runCommand('exit', 'link').finally(() => {
    leaving = undefined;
  });
  return leaving;
}

/**
 * Esc (inventory §4): inside a pod it leaves, as `exit`; else it clears the skill filter, unless the visitor is at the
 * booth (#344), where no lit pod shows; else it shows the about panel, the home view, and what the terminal started with (#361).
 * Only `exit` runs.
 */
export function escapeScene(): void {
  if ($insidePod.get() !== undefined) {
    void leavePod();
    return;
  }
  if ($sceneFilter.get() !== undefined && !$booth.get()) {
    $sceneFilter.set(undefined);
    return;
  }
  closePanel();
  askHome();
  if (start && $terminal.get().entries.at(-1)?.input !== start.input)
    append({ id: newEntryId(), source: 'page', ...start });
}

function pushHistory(input: string): void {
  const { history } = $terminal.get();
  if (input !== '' && history.at(-1) !== input) $terminal.setKey('history', [...history, input]);
}

/** The result, and the parsed command when its verb is a known one. */
async function resultFor(
  input: string,
): Promise<{ result: CommandResult; command?: ParsedCommand; unlocked?: Line[] }> {
  if (input === '') return { result: { kind: 'lines', lines: [] } };
  const parsed = parse(input);
  if (!parsed.ok) return { result: { kind: 'error', message: parsed.error } };
  if ($snapshot.get().status === 'loading') await snapshotSettled();
  // A game command waits for the sequence that plays, so two never fight over one pod (design §3).
  if (GAME_VERBS.has(parsed.command.verb ?? '')) await sequenceDone();
  // Running earns first-command before the command reads the badges, so `get badges` agrees with
  // the line printed under it (design §6.1). Deleting the badges earns nothing (#258).
  const unlocked = resetsBadges(parsed.command) ? [] : recordRun([], {});
  // A lazy chunk (YAML, the interior) can fail to load, offline or after a deploy: say so, as kubectl would. For a step
  // inside a pod, a page from before the deploy reloads first (#346).
  const result = await execute(parsed.command, { ...runContext(), progress: progress() }).catch(
    async (): Promise<CommandResult> => {
      if (parsed.command.verb === 'exec') await reloadInto(parsed.command.raw);
      return { kind: 'error', message: 'Unable to connect to the server' };
    },
  );
  return commandFor(parsed.command) ? { result, command: parsed.command, unlocked } : { result, unlocked };
}

/** The server-rendered first result, which Esc brings back. */
let start: Pick<Entry, 'input' | 'result'> | undefined;

/**
 * Shows the server-rendered first result (`kubectl cluster-info`) as the first entry, so the
 * hydrated island matches the HTML. Only before anything has run, so a cleared terminal stays clear.
 */
export function seedTerminal(input: string, result: CommandResult): void {
  start = { input, result };
  const { entries, history } = $terminal.get();
  if (entries.length > 0 || history.length > 0) return;
  append({ id: newEntryId(), input, source: 'page', result });
}

/** Ctrl+C: echoes the line with `^C` and runs nothing (no history, no announcement). */
export function echoCancel(input: string): void {
  append({ id: newEntryId(), input: `${input}^C`, source: 'input', result: { kind: 'lines', lines: [] } });
}

/**
 * Prints what the contact form did under `$ <input>`, as the concept does. Nothing runs: history, the
 * panel, and the selection stay. `apply` sends a packet through the scene: the message was created, or
 * the cluster turned it down.
 */
export function printToTerminal(
  input: string,
  lines: Line[],
  { apply }: { apply?: 'created' | 'rejected' | undefined } = {},
): void {
  const entry: Entry = { id: newEntryId(), input, source: 'form', result: { kind: 'lines', lines } };
  append(entry);
  announce(summarize(entry));
  if (apply) $lastRun.set({ id: entry.id, request: { apply } });
}

/**
 * What a run adds to the badges (design §6): the detail its panel opened is seen (a game command's
 * panel isn't: game commands don't count, decision 4), a restart and an easter egg earn theirs.
 * Returns the unlock lines, printed under the output.
 */
function badgeLines(command: ParsedCommand | undefined, result: CommandResult, effect?: PanelEffect): Line[] {
  const key = result.game ? undefined : result.pod === undefined ? seenKey(effect?.panel) : 'interior';
  return recordRun(key === undefined ? [] : [key], {
    restart: command?.verb === 'rollout' && result.game !== undefined,
    egg: result.egg === true,
  });
}

/**
 * The pod the terminal is in after `result` (#259): none once it leaves (`exit`, Esc, the
 * breadcrumb, `chaos start`, and Self-heal mark `leave`) or shows something else that stands in the harbor, so the card
 * and the scene agree (#366); the pod it enters, else where it was. A list, an error, a typo, an egg, or another game
 * command inside a pod keeps the visitor there.
 */
export function nextPod(current: string | undefined, result: CommandResult): string | undefined {
  // What is in the pod, itself included, comes with `pod`. The contact form stands nowhere.
  if (result.pod !== undefined) return result.pod;
  const outside =
    (result.kind === 'detail' && result.target.kind !== 'contact') ||
    (result.kind === 'table' && result.filter !== undefined);
  return result.leave || outside ? undefined : current;
}

let queue = Promise.resolve();

/**
 * Runs one line at a time, in order, so a line typed while `exec` loads its chunk runs inside the pod
 * (#106). Each run settles, so one failure can't stop the queue. `leave`: the run leaves the pod it is
 * in, whatever it prints (the breadcrumb's buttons, #259). `from`: the lists that lead back from what it opens (#380).
 */
export const runCommand = (
  input: string,
  source: RunSource,
  { leave = false, from }: { leave?: boolean; from?: From | undefined } = {},
): Promise<void> => (queue = queue.then(() => run(input, source, leave, from)).catch(() => undefined));

async function run(input: string, source: RunSource, leave: boolean, from?: From): Promise<void> {
  const trimmed = input.trim();
  pushHistory(trimmed);
  const generation = gameGeneration();
  const { result, command, unlocked: early = [] } = await resultFor(trimmed);
  // Every run passes here once, even a game command dropped below; a blank line isn't a command.
  if (trimmed !== '') countRun(command);
  // The game reset while this waited (the visitor left `/`): a game command from before it is dropped.
  if (result.game && gameGeneration() !== generation) return;
  if (result.kind === 'action' && result.action === 'clear') {
    clearTerminal();
    return;
  }
  // Whatever runs, the visitor is done at the booth (#344), unless it's what goes there.
  leaveBooth();
  $insidePod.set(leave ? undefined : nextPod($insidePod.get(), result));
  if (result.reset) resetProgress();
  const effect = command && panelEffect(command, result, $liveSnapshot.get());
  // Unlock lines print after the command's own output, in its entry (design §6.1); none after a reset.
  const unlocked = trimmed === '' || result.reset ? [] : [...early, ...badgeLines(command, result, effect)];
  const entry: Entry = {
    id: newEntryId(),
    input: result.echo ?? trimmed,
    source,
    result: unlocked.length === 0 ? result : { ...result, after: [...(result.after ?? []), ...unlocked] },
    ...(unlocked.length > 0 && { unlocked }),
  };
  // The terminal opens for what was typed, for text with no view, and for a game command, whose lines show
  // nowhere else: no answer lands in a folded box. Phones have no terminal: their window shows every run.
  if (source === 'input' || !effect || result.game) $terminalOpen.set(true);
  if (effect || !onDesk()) $panelOpen.set(true);
  if (effect) {
    // The panel first: the scene reads it when the selection clears (`top skills` keeps the camera).
    // The same view again (`delete pod` on the pod that shows) keeps its way back.
    const last = $panel.get();
    const way = from ?? (sameTarget(last?.target, effect.panel) ? last : undefined);
    $panel.set(effect.panel && { ...way, target: effect.panel, id: entry.id });
    $selection.set(effect.selection);
    if (effect.filter !== 'keep') $sceneFilter.set(effect.filter === 'clear' ? undefined : effect.filter);
    // The about view (`cluster-info`) also brings a dragged camera home.
    if (effect.panel === undefined) askHome();
  }

  if (result.booth) {
    const node: Selection = { kind: 'node', name: BOOTH_NODE };
    // After the cards opened, which end a visit, and before the selection, which sends the scene there. An entry of its
    // own id would show personal's details on a phone's flat map, in place of this answer.
    $booth.set('hello');
    $panel.set({ target: node, id: 0 });
    $selection.set(node);
  }

  append(entry);
  $terminal.setKey('announcement', summarize(entry));
  // An easter egg sends no packet (design §7).
  if (command && !result.egg) $lastRun.set({ id: entry.id, request: { command, result } });
  // A game command's sequence plays outside the queue, so what is typed next runs at once (design §3).
  if (result.game) void play(result.game, entry.id);
}
