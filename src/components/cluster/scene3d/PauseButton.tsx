import { useStore } from '@nanostores/react';

import { Icon } from '@/components/ui/Icon';
import { letGo } from '@/components/ui/let-go';
import { plateButton } from '@/components/ui/recipes';
import { $motionPaused } from '@/lib/state/motion';

/** The heartbeats never end, so the page has its own way to stop them (WCAG 2.2.2). An icon since #359. */
export function PauseButton() {
  const paused = useStore($motionPaused);
  const name = paused ? 'Resume motion' : 'Pause motion';
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      data-cursor={paused ? 'steam' : 'anchor'}
      onClick={(event) => {
        letGo(event);
        $motionPaused.set(!paused);
      }}
      className={`${plateButton()} px-0!`}
    >
      <Icon d={paused ? 'm8 5 11 7-11 7z' : 'M9 6v12M15 6v12'} />
    </button>
  );
}
