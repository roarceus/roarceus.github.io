import { readRunParam } from '@/lib/state/deep-link';
import { $panel, $panelOpen, closePanel } from '@/lib/state/panel';
import { runCommand } from '@/lib/state/run';
import { $terminal } from '@/lib/state/terminal';

/**
 * `?run=` deep links in the browser (design doc stage-3 §5.6, SPEC §4 "One playground"):
 * - On load, a read-only `?run=` runs (anything else is ignored).
 * - Every run updates the URL: a `describe` adds a history entry (so Back steps through views),
 *   other read-only commands replace it, and anything a link must not run drops `run`. So does closing
 *   the details for the start (`clear`, Esc): nothing on screen is left to link to. Folding them (`Hide`, or
 *   `Close` on a phone) keeps it: the selection still shows.
 * - Back and Forward run the command in the URL without adding history; a URL without `run` goes
 *   back to the about panel.
 * Returns a function that stops all of it.
 */

/** The current URL with `run` set (or removed), keeping other parameters and the hash. */
function urlWith(run: string | undefined): string {
  const params = new URLSearchParams(window.location.search);
  if (run === undefined) params.delete('run');
  else params.set('run', run);
  const query = params.toString();
  return `${window.location.pathname}${query === '' ? '' : `?${query}`}${window.location.hash}`;
}

function drop(): void {
  if (new URLSearchParams(window.location.search).has('run'))
    window.history.replaceState(window.history.state, '', urlWith(undefined));
}

const linkable = (input: string): string | undefined =>
  readRunParam(`?${new URLSearchParams({ run: input }).toString()}`);

export function startDeepLinks(): () => void {
  let seen = $terminal.get().entries.at(-1)?.id;

  const unlisten = $terminal.listen(({ entries }) => {
    const last = entries.at(-1);
    if (last?.id === seen) return;
    seen = last?.id;
    if (!last) {
      drop();
      return;
    }
    // A deep link or Back/Forward ran it, so the URL already says this; the page's own entry and
    // what the contact form prints aren't runs.
    if (last.source === 'deep-link' || last.source === 'page' || last.source === 'form') return;
    const run = linkable(last.input);
    if (run === undefined) drop();
    else if (last.result.kind === 'detail') window.history.pushState(null, '', urlWith(run));
    else window.history.replaceState(window.history.state, '', urlWith(run));
  });

  // Closed with no view left, whichever of the two went last. A run that shows the about view opens the
  // details before it sets the view, so it isn't caught here.
  const closed = () => {
    if (!$panelOpen.get() && $panel.get() === undefined) drop();
  };
  const unlistenOpen = $panelOpen.listen(closed);
  const unlistenPanel = $panel.listen(closed);

  const onPopState = () => {
    const run = readRunParam(window.location.search);
    if (run !== undefined) {
      void runCommand(run, 'deep-link');
      return;
    }
    closePanel();
  };
  window.addEventListener('popstate', onPopState);

  const initial = readRunParam(window.location.search);
  if (initial !== undefined) void runCommand(initial, 'deep-link');

  return () => {
    unlisten();
    unlistenOpen();
    unlistenPanel();
    window.removeEventListener('popstate', onPopState);
  };
}
