import { BADGE_TYPES } from '@/lib/game/badges';
import type { ParsedCommand } from '@/lib/parser/parse';

import { apply } from './apply';
import { describe } from './describe';
import { get } from './get';
import { help } from './help';
import { about, clear, clusterInfo, config, portForward, version } from './info';
import { logs } from './logs';
import { top } from './top';

import type { Command, DataContext } from './types';

/** The interior chunk (#106): one loader, so the island carries one lazy import. */
export const interior = () => import('./interior');

/**
 * `exec`, `exit`, and `decode` (#106): they load the interior chunk when they run.
 * `exec` and `exit` move the terminal, so `?run=` refuses them.
 */
const podCommands = (['exec', 'exit', 'decode'] as const).map((verb): Command => ({
  verb,
  readOnly: verb === 'decode',
  needsData: true,
  run: async (cmd, ctx) => (await interior())[verb](cmd, ctx),
  complete: (args, ctx) =>
    verb === 'exec' && args.length <= 1 ? (ctx.snapshot?.projects.map(({ slug }) => slug) ?? []) : [],
}));

/** The game chunk (Stage 6): one loader too, which `run.ts` uses for the easter eggs. */
export const game = () => import('./game');

/**
 * The game commands (Stage 6). They change the cluster, so `?run=` refuses them.
 */
const gameCommands: Command[] = [
  {
    verb: 'delete',
    readOnly: false,
    needsData: true,
    run: async (cmd, ctx) => (await game()).deletePod(cmd, ctx),
    complete: (args, ctx) => {
      if (args.length === 1) return ['pod', 'badges'];
      if (BADGE_TYPES.has((args[0] ?? '').toLowerCase())) return args.length === 2 ? ['--all'] : [];
      // More names after the first (`delete pod a b c`, #256), each once; Self-heal's selector first.
      const typed = new Set(args.slice(1, -1));
      const names = (ctx.snapshot?.projects ?? []).map(({ slug }) => slug).filter((slug) => !typed.has(slug));
      return args.length === 2 ? ['--field-selector=status.phase=Failed', ...names] : names;
    },
  },
  {
    verb: 'chaos',
    readOnly: false,
    needsData: true,
    run: async (cmd, ctx) => (await game()).chaos(cmd, ctx),
    complete: (args) => (args.length === 1 ? ['start'] : []),
  },
  {
    verb: 'rollout',
    readOnly: false,
    needsData: true,
    run: async (cmd, ctx) => (await game()).rollout(cmd, ctx),
    complete: (args, ctx) =>
      args.length === 1
        ? ['restart']
        : args.length === 2
          ? (ctx.snapshot?.projects
              .filter(({ node, cloneOf }) => node !== undefined && cloneOf === undefined)
              .map(({ slug }) => `deploy/${slug}`) ?? [])
          : [],
  },
  {
    verb: 'scale',
    readOnly: false,
    needsData: true,
    run: async (cmd, ctx) => (await game()).scale(cmd, ctx),
    complete: (args, ctx) =>
      args.length === 1
        ? (ctx.snapshot?.projects
            .filter(
              ({ node, cloneOf }) =>
                cloneOf === undefined &&
                ctx.snapshot?.nodes.some((each) => each.name === node && !each.cordoned),
            )
            .map(({ slug }) => `deploy/${slug}`) ?? [])
        : // Then the count, the concept's 1 to 4 (#276).
          args.length === 2
          ? ['1', '2', '3', '4'].map((count) => `--replicas=${count}`)
          : [],
  },
];

/**
 * `get`, plus `get badges` (design §6.1) and the `get secrets` easter egg (§7), which load the game
 * chunk. Inside a pod the interior answers `get secrets` before this runs.
 */
const getWithBadges: Command = {
  ...get,
  needsData: true,
  run: async (cmd: ParsedCommand, ctx: DataContext) => {
    const type = (cmd.args[0] ?? '').toLowerCase();
    if (BADGE_TYPES.has(type)) return (await game()).getBadges(cmd, ctx);
    const egg = /^secrets?$/.test(type) ? (await game()).egg(cmd) : undefined;
    return egg ?? get.run(cmd, ctx);
  },
  complete: (args, ctx, namespace) => [
    ...get.complete(args, ctx, namespace),
    ...(args.length <= 1 ? ['badges'] : []),
  ],
};

/** Every command by verb (SPEC §7). */
export const registry: ReadonlyMap<string, Command> = new Map(
  [
    getWithBadges,
    describe,
    top,
    logs,
    apply,
    about,
    version,
    clusterInfo,
    config,
    portForward,
    help,
    clear,
    ...podCommands,
    ...gameCommands,
  ].map((command) => [command.verb, command]),
);
