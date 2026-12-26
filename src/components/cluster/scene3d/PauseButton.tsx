import { letGo } from '@/components/ui/let-go';
import { plateButton } from '@/components/ui/recipes';

interface Props {
  paused: boolean;
  onPause: (pause: boolean) => void;
}

/** The heartbeats never end, so the page has its own way to stop them (WCAG 2.2.2). An icon since #359. */
export function PauseButton({ paused, onPause }: Props) {
  const name = paused ? 'Resume motion' : 'Pause motion';
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      data-cursor={paused ? 'steam' : 'anchor'}
      onClick={(event) => {
        letGo(event);
        onPause(!paused);
      }}
      className={`${plateButton()} px-0!`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-4.25 fill-none stroke-current stroke-2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={paused ? 'm8 5 11 7-11 7z' : 'M9 6v12M15 6v12'} />
      </svg>
    </button>
  );
}
