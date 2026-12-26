import { useStore } from '@nanostores/react';

import { letGo } from '@/components/ui/let-go';
import { plateButton } from '@/components/ui/recipes';
import { $controlsHidden } from '@/lib/state/controls';

/**
 * Hides the buttons at the bottom of the harbor, and itself stays to bring them back (#359). One button, so it keeps the
 * focus. In a narrow window it says one word, with its full name for screen readers.
 */
export function HideButtons() {
  const hidden = useStore($controlsHidden);
  return (
    <button
      type="button"
      data-cursor={hidden ? 'open' : 'shut'}
      onClick={(event) => {
        letGo(event);
        $controlsHidden.set(!hidden);
      }}
      className={`${plateButton()} phone:hidden`}
    >
      <span>
        {hidden ? 'Show' : 'Hide'}
        <span className="max-[68.75rem]:sr-only"> buttons</span>
      </span>
    </button>
  );
}
