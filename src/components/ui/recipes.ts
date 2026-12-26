/**
 * Class recipes shared by the Astro primitives now and the React islands later (Stages 3 and 4), so
 * both render the same "tool" chrome (SPEC §5, ADR 0002). Plain strings: no React, no DOM.
 */

/** Minimum 44 by 44 touch target (SPEC §4). */
export const target = 'min-h-11 min-w-11';

/** Visible keyboard focus on every interactive element. */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft';

const motion = 'transition-colors duration-ui ease-out';

// The concept's .btn: Inter 13px, regular weight.
const BUTTON_BASE = [
  'inline-flex items-center justify-center gap-2 rounded-md font-sans text-[0.8125rem]',
  'whitespace-nowrap',
  focusRing,
  motion,
].join(' ');

/**
 * `target` draws the button 44px tall. `concept` draws the concept's 36px button and grows its hit area
 * to 44px with a transparent `::after` 5px above and below (4px, plus the 1px border it sits inside;
 * gap audit §6). Only where nothing else sits within 5px of it (the top bar).
 */
const BUTTON_SIZES = {
  target: `px-4 ${target}`,
  // The concept's padding, 6px 12px.
  concept:
    "relative min-h-9 px-3 min-w-11 after:absolute after:inset-x-0 after:-inset-y-1.25 after:content-['']",
} as const;

const BUTTON_VARIANTS = {
  // Dark text on orange. Hover lightens, as in the concept.
  primary: 'bg-primary text-on-accent hover:bg-primary-hover',
  secondary: 'border border-border-strong text-text hover:border-accent-soft hover:text-accent-soft',
  ghost: 'text-text hover:text-accent-soft',
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;

export function button(variant: ButtonVariant, size: keyof typeof BUTTON_SIZES = 'target'): string {
  return `${BUTTON_BASE} ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]}`;
}

/** Text input edge: an input is identified by its boundary, so it needs 3:1. */
export const inputBorder = 'border border-border-input';

/** Command chip: runs (or, until Stage 3, links to) a kubectl command. */
export function chip(): string {
  return [
    'inline-flex items-center rounded-md border border-border-strong px-3 font-mono text-sm text-text',
    'whitespace-nowrap hover:border-accent-soft hover:text-accent-soft',
    target,
    focusRing,
    motion,
  ].join(' ');
}

const TOP_BUTTON =
  'text-[0.78125rem]! gap-1.5! after:absolute after:inset-x-0 after:-inset-y-1.25 phone:after:-inset-y-1';

const PLATE_KINDS = {
  plain: 'px-3.25 font-medium text-text hover:text-accent phone:max-[22.5rem]:px-2',
  main: 'bg-accent-fill px-3.25 font-semibold text-accent-soft hover:text-accent phone:max-[22.5rem]:px-2',
  // The header's plate (#359) is 34px tall and doesn't cut anything off, so a press reaches past it to 44px. The gaps
  // between its words and up to the orange are the same, since two paddings meet between the first two.
  view: `${TOP_BUTTON} pr-2 pl-3 font-medium text-text hover:text-accent before:right-2! before:left-8.25! phone:pr-1.5 phone:before:right-1.5!`,
  resume: `${TOP_BUTTON} pr-4 pl-2 font-medium text-text hover:text-accent before:right-4! before:left-2! phone:pr-3.25 phone:pl-1.75 phone:before:right-3.25! phone:before:left-1.75!`,
  solid: `${TOP_BUTTON} rounded-r-[0.625rem] bg-accent px-3.25 font-semibold text-on-accent`,
  heal: 'px-3.25 font-semibold text-status-failed',
  // Seven of them share a line, so they stand closer. The open one keeps its line, in white: orange is the hover's.
  section:
    '[--line:0.5625rem] px-2.25 font-medium text-text hover:text-accent aria-current:before:scale-x-100 not-hover:aria-current:before:bg-text desk:max-[64rem]:px-1.5',
} as const;

/**
 * A button on a plate (`plate` in global.css, #359): no edge of its own. On hover its text turns orange and a line slides
 * in under it from the left, with no fill.
 */
export function plateButton(kind: keyof typeof PLATE_KINDS = 'plain'): string {
  return [
    'relative isolate inline-flex min-w-9 shrink-0 items-center justify-center gap-1 phone:min-w-11 pointer-coarse:min-w-11',
    'font-sans text-[0.8125rem] whitespace-nowrap transition-colors duration-ui ease-out',
    'before:absolute before:inset-x-(--line,0.8125rem) before:bottom-1.25 before:h-0.5 before:origin-left before:scale-x-0',
    'before:rounded-full before:bg-current before:transition-transform before:duration-ui hover:before:scale-x-100',
    focusRing,
    // Inside its edge: the plate cuts off what sticks out.
    'focus-visible:-outline-offset-2',
    PLATE_KINDS[kind],
  ].join(' ');
}

/** Panel surface for cards, the detail panel, and the cluster stage frame. */
export function panel(): string {
  return 'rounded-lg border border-border bg-surface-1';
}

/** Status pill states (SPEC §5 state language), shared by StatusPill.astro and StatusPill.tsx. */
export type Status = 'running' | 'completed' | 'pending' | 'failed' | 'in-progress' | 'issued';
export type StatusShape = 'filled' | 'half' | 'cross' | 'ring';

export const STATUS_LABELS: Record<Status, string> = {
  running: 'Running',
  completed: 'Completed',
  pending: 'Pending',
  failed: 'Failed',
  'in-progress': 'In progress',
  issued: 'Issued',
};

export const STATUS_LOOK: Record<Status, { shape: StatusShape; color: string; fill: string }> = {
  running: { shape: 'filled', color: 'text-status-running', fill: 'bg-status-running-soft' },
  issued: { shape: 'filled', color: 'text-status-running', fill: 'bg-status-running-soft' },
  pending: { shape: 'half', color: 'text-status-pending', fill: 'bg-status-pending-soft' },
  'in-progress': { shape: 'half', color: 'text-status-pending', fill: 'bg-status-pending-soft' },
  failed: { shape: 'cross', color: 'text-status-failed', fill: 'bg-status-failed-soft' },
  completed: { shape: 'ring', color: 'text-status-completed', fill: 'bg-status-completed-soft' },
};

export const STATUS_PILL =
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap text-text';
