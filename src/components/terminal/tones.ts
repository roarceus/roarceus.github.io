import type { Line } from '@/lib/commands/types';

/** A line's or a cell's tone as its text color. */
export const TONE: Record<NonNullable<Line['tone']>, string> = {
  muted: 'text-text-muted',
  error: 'text-status-failed',
  ok: 'text-status-running',
  warn: 'text-status-pending',
};
