import type { CommandChip } from '@/config/chips';

import { RunLink } from './RunLink';

interface Props {
  chip: Pick<CommandChip, 'label' | 'command'>;
  base: string;
  className: string;
  /** Its view is the one in the details. */
  current?: boolean;
}

/** A command as a button (`src/config/chips.ts`), which says the whole command on hover. */
export function ChipLink({ chip: { label, command }, ...rest }: Props) {
  const run = `kubectl ${command}`;
  return (
    <RunLink run={run} title={run} source="chip" {...rest}>
      {label}
    </RunLink>
  );
}
