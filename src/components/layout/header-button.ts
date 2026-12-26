import { PLATE_BUTTON } from '@/components/ui/recipes';

/**
 * The buttons on the harbor's header plate (#359), which is 34px tall and doesn't cut anything off, so a press reaches
 * past it to 44px. Here and not with the other recipes, since no script needs them.
 */
const TOP_BUTTON =
  'text-[0.78125rem]! gap-1.5! after:absolute after:inset-x-0 after:-inset-y-1.25 phone:after:-inset-y-1';

// The gaps between its words and up to the orange are the same, since two paddings meet between the first two.
const KINDS = {
  view: 'pr-2 pl-3 font-medium text-text hover:text-accent before:right-2! before:left-8.25! phone:pr-1.5 phone:before:right-1.5!',
  resume:
    'pr-4 pl-2 font-medium text-text hover:text-accent before:right-4! before:left-2! phone:pr-3.25 phone:pl-1.75 phone:before:right-3.25! phone:before:left-1.75!',
  solid: 'rounded-r-[0.625rem] bg-accent px-3.25 font-semibold text-on-accent',
} as const;

export function headerButton(kind: keyof typeof KINDS): string {
  return `${PLATE_BUTTON} ${TOP_BUTTON} ${KINDS[kind]}`;
}
