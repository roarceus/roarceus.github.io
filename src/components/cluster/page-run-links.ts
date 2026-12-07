import { runCommand } from '@/lib/state/run';

/**
 * Page links that run a command in place on the dashboard (ADR 0005): the top bar's Contact button
 * and every object on the map carry `data-run`. They stay real links without JavaScript and for modified
 * clicks (new tab, new window). Returns a function that stops it.
 */

export function startPageRunLinks(): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    // Buttons too: the crumbs inside a pod (#107).
    const link = event.target.closest<HTMLElement>('a[data-run], button[data-run]');
    const run = link?.dataset.run;
    if (run === undefined) return;
    event.preventDefault();
    void runCommand(run, 'link');
  };
  document.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('click', onClick);
  };
}
