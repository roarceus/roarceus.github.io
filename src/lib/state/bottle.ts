import { $booth, leaveBooth } from './booth';
import { $panelOpen } from './panel';
import { $selection } from './selection';
import { $terminalOpen, foldTerminal } from './terminal';

/** What the bottle in the bay (#341) is called where a dock, an object, or a command would be. */
export const BOTTLE = 'bottle';

/**
 * Opens and closes the bottle's message through `show`. Whatever moves on closes it, as it ends the booth. No store of its
 * own: one made in the scene's code would cut `atom` out of what the page starts with, into a file more.
 */
export function bottleNote(show: (open: boolean) => void): { open: () => void; close: () => void } {
  let stops: (() => void)[] = [];
  const close = () => {
    if (stops.length === 0) return;
    for (const stop of stops) stop();
    stops = [];
    show(false);
  };
  return {
    close,
    open: () => {
      // The paper needs the room the other cards take.
      leaveBooth();
      $panelOpen.set(false);
      foldTerminal();
      if (stops.length > 0) return;
      stops = [
        $selection.listen(close),
        ...[$panelOpen, $terminalOpen, $booth].map(($open) =>
          $open.listen((open) => {
            if (open) close();
          }),
        ),
      ];
      show(true);
    },
  };
}
