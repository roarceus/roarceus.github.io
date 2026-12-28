import { focusRing, PLATE_BUTTON } from '@/components/ui/recipes';

/**
 * The buttons on the harbor's header plate (#359), which is 40px tall (36px on phones) and doesn't cut anything off, so a
 * press reaches past it to 44px. Here and not with the other recipes, since no script needs them.
 */
const TOP_BUTTON = 'gap-1.5! after:absolute after:inset-x-0 after:-inset-y-0.5 phone:after:-inset-y-1';

// The gaps between its words and up to the orange are the same, since two paddings meet between the first two.
// From 360 to 383px they're smaller, or the plate covers the end of my name. Under 360px it has a row of its own.
const KINDS = {
  view: [
    'pr-2 pl-3 font-medium text-text hover:text-accent before:right-2! before:left-8.25! phone:pr-1.5 phone:before:right-1.5!',
    'phone:min-[22.5rem]:max-[24rem]:pr-1 phone:min-[22.5rem]:max-[24rem]:pl-2 phone:min-[22.5rem]:max-[24rem]:before:right-1! phone:min-[22.5rem]:max-[24rem]:before:left-7.25!',
  ].join(' '),
  resume: [
    'pr-4 pl-2 font-medium text-text hover:text-accent before:right-4! before:left-2! phone:pr-3.25 phone:pl-1.75 phone:before:right-3.25! phone:before:left-1.75!',
    'phone:min-[22.5rem]:max-[24rem]:pr-2 phone:min-[22.5rem]:max-[24rem]:pl-1 phone:min-[22.5rem]:max-[24rem]:before:right-2! phone:min-[22.5rem]:max-[24rem]:before:left-1!',
  ].join(' '),
  solid:
    'rounded-r-[0.625rem] bg-accent px-3.25 font-semibold text-on-accent phone:min-[22.5rem]:max-[24rem]:px-2',
} as const;

export function headerButton(kind: keyof typeof KINDS): string {
  // The ring lies outside: on the orange it couldn't be seen (#315).
  return `${PLATE_BUTTON} ${focusRing} ${TOP_BUTTON} ${KINDS[kind]}`;
}
