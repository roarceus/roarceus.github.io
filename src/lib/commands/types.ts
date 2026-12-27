import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { Progress } from '@/lib/game/badges';
import type { ParsedCommand } from '@/lib/parser/parse';
import type { Route } from '@/lib/scene/route';

/**
 * What a command returns (design doc stage-3 §5.2). Plain data, never HTML: the terminal renders it as
 * React elements, so nothing a visitor types or links can become markup.
 */

/**
 * A table cell: text, optionally a command to run on click (`run`) or a link (`href`), or colored
 * (`tone`: `get badges`' STATUS).
 */
export type Cell = string | { text: string; run?: string; href?: string; tone?: Line['tone'] };

/** A piece of a line: text, or a command to click (`help`'s lines, concept L476). */
export type Part = string | { text: string; run: string };

export interface Line {
  /** The whole line; with `parts`, their texts joined. */
  text: string;
  run?: string;
  href?: string;
  tone?: 'muted' | 'error' | 'ok' | 'warn';
  parts?: Part[];
}

/** What the detail panel shows (design doc §5.3). */
export interface Selection {
  /**
   * `contact` is the manifest form (`apply -f contact.yaml`); its name is `metadata.name`. `component` is a
   * control plane static pod, `certificate` and `achievement` use their ids, and `home` is the scene's home
   * view (design doc stage-4 §5).
   */
  kind: 'node' | 'pod' | 'contact' | 'component' | 'certificate' | 'achievement' | 'home';
  name: string;
}

/** The panel's list views (inventory §3): what `get nodes`, `top skills`, and the like show. */
export type ListPanel =
  | 'experience'
  | 'projects'
  | 'skills'
  | 'certificates'
  | 'achievements'
  | 'updates'
  /** `get badges` (Stage 6). */
  | 'badges';

/**
 * What the detail panel shows, apart from what the scene selects: `get certificates` shows the list
 * while the first certificate is selected. `skill` is `get pods -l skill=<name>`'s view.
 */
export type PanelTarget =
  | Selection
  | { kind: ListPanel }
  | { kind: 'skill'; name: string }
  | { kind: 'interior'; view: InteriorView };

export interface Column {
  key: string;
  label: string;
}

/**
 * A piece of an interior panel view (inventory §5), in the order it shows: `kv` rows, prose (`rule`: the
 * decoded story's left rule), a YAML block, an eyebrow line, buttons that run commands (`chips`: the
 * small skill style), an endpoint with its outside link, and an event line.
 */
export type InteriorBlock =
  | { kind: 'kv'; rows: { key: string; value: string }[] }
  | { kind: 'prose'; text: string; rule?: true }
  | { kind: 'yaml'; text: string }
  | { kind: 'eyebrow'; text: string }
  | { kind: 'runs'; items: { label: string; run: string }[]; primary?: true; chips?: true; leave?: true }
  | { kind: 'port'; name: string; href: string }
  | { kind: 'event'; when: string; type: 'Normal' | 'Warning'; reason: string; message: string };

/**
 * The panel view inside a pod (#107): built by the lazy interior chunk and carried on its results, so the
 * island only renders it. `run` is the eyebrow.
 */
export interface InteriorView {
  part: 'container' | 'configmap' | 'secret' | 'decoded' | 'service' | 'events';
  pod: string;
  run: string;
  title: string;
  blocks: InteriorBlock[];
}

/**
 * A game command's sequence as timed steps (design §3): built in the lazy game chunk
 * (`lib/game/steps.ts`), played by the sequencer in `lib/state/game.ts`.
 */
export type Step =
  | { kind: 'phase'; slug: string; phase: PodPhase }
  | { kind: 'size'; slug: string; size: number }
  | { kind: 'replicas'; slug: string; count: number }
  /** A replica starts or stops waiting for room on its node (#280). */
  | { kind: 'queue'; slug: string; waiting: boolean }
  /** Packets through the scene; dropped under reduced motion. */
  | { kind: 'route'; route: Route }
  /** 0 under reduced motion. */
  | { kind: 'wait'; ms: number }
  /** Skipped once the visitor's selection is no longer the one the play started with. */
  | { kind: 'select'; selection: Selection | undefined }
  /**
   * The final lines, as a new entry with no echo; `join` adds them under the command's own output
   * instead (scale-down's one line per replica, #257), or a new entry once that one is gone.
   */
  | { kind: 'print'; lines: Line[]; join?: true };

/**
 * What every result may add (#106): `pod` is the pod the terminal is inside after it (the interior
 * commands set it), `echo` replaces the line echoed after `$ ` (`decode`), and
 * `view` is the interior panel view it opens (#107). `left` is the pod `exit` leaves, which it shows;
 * `leave` marks a result that leaves the pod (`exit`, #259; `chaos start` and Self-heal, #362); so does a detail of something outside it (#366).
 * `game` is a game command's sequence (Stage 6, design §3), which plays after the result prints; a
 * first `select` step also opens that object's panel. `after` prints under the output, in the same
 * entry: `get badges`' footer and badge unlock lines (stage-6 design §6.1). `egg` marks an easter egg,
 * which unlocks its badge (Task 7). `reset` asks `run.ts` to clear the badges and the explored list
 * (`delete badges --all`, #258).
 */
interface ResultBase {
  pod?: string | undefined;
  echo?: string;
  view?: InteriorView;
  left?: string;
  leave?: true;
  game?: Step[];
  after?: Line[];
  egg?: true;
  reset?: true;
  /** `describe svc sohan`: the visitor goes to my booth (#344). */
  booth?: true;
}

export type CommandResult = ResultBase &
  /**
   * In a table, `warning` prints above it (kubectl's stderr line) and `filter` is a skill label
   * selector the scene lights up (`get pods -l skill=go`).
   */
  (
    | {
        kind: 'table';
        caption: string;
        columns: Column[];
        rows: Record<string, Cell>[];
        warning?: string;
        filter?: { skill: string };
      }
    /** The detail panel shows `target`; `lines` echo in the terminal. */
    | { kind: 'detail'; target: Selection; lines: Line[] }
    | { kind: 'yaml'; text: string }
    /**
     * `stream`: the terminal reveals the lines one by one (instantly under reduced motion). `about`: the
     * panel goes back to the about view (`cluster-info`), clearing the selection and the skill filter.
     */
    | { kind: 'lines'; lines: Line[]; stream?: boolean; about?: true }
    /** `suggestion` is a whole command line, printed under "Did you mean this?". */
    | { kind: 'error'; message: string; suggestion?: string }
    | { kind: 'action'; action: 'clear' | 'navigate' | 'open'; href?: string; lines?: Line[] }
  );

export interface CommandContext {
  /** Missing until `cluster.<hash>.json` loads (or when it failed). */
  snapshot: ClusterSnapshot | undefined;
  /** Site version and commit, known at page build time (no data needed for `version`). */
  build: { version: string; commit: string };
  /** `url('')`: the base path every internal href is joined to. */
  base: string;
  /** The clock for AGE columns. */
  now: Date;
  /** The pod the terminal is inside (`exec`), if any. */
  pod?: string | undefined;
  /** Badges and seen keys (Stage 6), for `get badges`. */
  progress?: Progress | undefined;
}

export type DataContext = CommandContext & { snapshot: ClusterSnapshot };

interface CommandBase {
  /** The kubectl verb; `help` and `clear` are programs that map to verbs of the same name. */
  verb: string;
  /** On the `?run=` deep-link allowlist (design doc §5.6). */
  readOnly: boolean;
  /** Candidates for the last of `args` (positionals after the verb), unfiltered; `namespace` is `-n`. */
  complete(args: string[], ctx: CommandContext, namespace?: string): string[];
}

export type Command = CommandBase &
  (
    | { needsData: true; run(cmd: ParsedCommand, ctx: DataContext): CommandResult | Promise<CommandResult> }
    | {
        needsData: false;
        run(cmd: ParsedCommand, ctx: CommandContext): CommandResult | Promise<CommandResult>;
      }
  );
