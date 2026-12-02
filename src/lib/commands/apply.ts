import { error } from './format';

import type { Command } from './types';

/**
 * `kubectl apply -f contact.yaml` (SPEC §7, ADR 0005): opens the contact manifest in the details panel.
 * Any apply line naming contact opens it (concept L499). The only file in this cluster, so any other
 * path does not exist, as kubectl says.
 */

export const CONTACT_FILE = 'contact.yaml';
const OPEN = `kubectl apply -f ${CONTACT_FILE}`;

export const apply: Command = {
  verb: 'apply',
  readOnly: false,
  needsData: false,
  run: (cmd) => {
    if (/contact/i.test(cmd.raw)) {
      return {
        kind: 'detail',
        target: { kind: 'contact', name: 'sohan' },
        lines: [{ text: `opened ${CONTACT_FILE} in the panel` }],
      };
    }
    const file = cmd.flags.f;
    if (file === undefined) return error('error: must specify one of -f and -k', OPEN);
    if (file === true) return error("error: flag needs an argument: 'f' in -f", OPEN);
    return error(`error: the path "${file}" does not exist`, OPEN);
  },
  complete: () => [],
};
