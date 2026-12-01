import { focusRing } from '@/components/ui/recipes';
import type { Crumb } from '@/lib/scene/crumbs';

interface Props {
  items: readonly Crumb[];
  onRun: (command: string) => void;
  /** The cluster part also resets the camera. */
  onHome: () => void;
}

/**
 * Where the selection sits in the scene (stage-4 design doc §9): `sohan-cluster / <node> / pod/<slug>`.
 * Every part is a button that runs its command, so climbing back up is one click or Enter.
 */
export function Crumbs({ items, onRun, onHome }: Props) {
  return (
    <nav aria-label="Scene location" className="pointer-events-auto inline-flex max-w-full">
      <ol className="flex min-w-0 items-center rounded-md bg-(--scene-bg)/85 px-1 font-mono text-xs">
        {items.map((crumb, index) => {
          const last = index === items.length - 1;
          return (
            <li key={crumb.text} className="flex min-w-0 items-center">
              {index > 0 && (
                <span aria-hidden="true" className="px-0.5 text-text-muted">
                  /
                </span>
              )}
              <button
                type="button"
                aria-current={last ? 'location' : undefined}
                className={`min-h-6 cursor-pointer truncate rounded px-1 hover:text-accent-soft ${focusRing} ${last ? 'text-text' : 'text-text-muted'}`}
                onClick={() => {
                  if (crumb.home) onHome();
                  onRun(crumb.command);
                }}
              >
                {crumb.text}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
