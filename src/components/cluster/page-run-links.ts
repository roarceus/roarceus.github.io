import { DESK_QUERY } from '@/components/ui/useDesk';
import { runCommand } from '@/lib/state/run';

/**
 * Page links that run a command in place on the dashboard (ADR 0005): the top bar's Contact button
 * carries `data-run` there. They stay real links without JavaScript, on phones (until the
 * details window, #179), and for modified clicks (new tab, new window). Returns a function that stops it.
 */

export function startPageRunLinks(): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[data-run]');
    const run = link?.dataset.run;
    if (run === undefined || !window.matchMedia(DESK_QUERY).matches) return;
    event.preventDefault();
    void runCommand(run, 'link');
  };
  document.addEventListener('click', onClick);
  return () => {
    document.removeEventListener('click', onClick);
  };
}
