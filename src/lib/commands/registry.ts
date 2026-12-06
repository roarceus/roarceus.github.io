import { isEnabled } from '@/config/features';

import { apply } from './apply';
import { describe } from './describe';
import { get } from './get';
import { help } from './help';
import { about, clear, clusterInfo, config, portForward, version } from './info';
import { logs } from './logs';
import { top } from './top';

import type { Command } from './types';

/** The interior chunk (#106): one loader, so the island carries one lazy import. */
export const interior = () => import('./interior');

/**
 * `exec`, `exit`, and `decode` (#106), behind `podInterior`: they load the interior chunk when they run.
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

/** Every command by verb (SPEC §7). */
export const registry: ReadonlyMap<string, Command> = new Map(
  [
    get,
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
    ...(isEnabled('podInterior') ? podCommands : []),
  ].map((command) => [command.verb, command]),
);
