import { atom } from 'nanostores';

import { BOOTH_NODE } from '@/lib/commands/booth';

import { $panelOpen } from './panel';
import { $selection } from './selection';
import { $terminalOpen } from './terminal';

/** What I show at the booth on `personal` (#344): the hello with its signpost, or one of the things I hand out. */
export type BoothView = 'hello' | 'postcard' | 'resume' | 'now';

/**
 * The visitor is at the booth, or on the way there while it loads. `kubectl describe svc sohan` alone sets it, and it
 * ends here, in one place: whatever moves the camera on changes the selection or opens a card, and `run.ts` ends it for
 * every other command. On the flat map nothing shows it: the command's answer has my links.
 */
export const $booth = atom<BoothView | undefined>(undefined);

export const leaveBooth = (): void => {
  $booth.set(undefined);
};

/** What had the focus as the visit began, which gets it back at the end. */
let opener: HTMLElement | undefined;
export const boothOpener = (): HTMLElement | undefined => opener;

/** The scene goes to the counter: my card needs the room the others take. */
export function visitBooth(): void {
  if (typeof document !== 'undefined')
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  $panelOpen.set(false);
  $terminalOpen.set(false);
}

$selection.listen((selection) => {
  if (selection?.name !== BOOTH_NODE) leaveBooth();
});
for (const $open of [$panelOpen, $terminalOpen])
  $open.listen((open) => {
    if (open) leaveBooth();
  });
