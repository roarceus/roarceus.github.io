import { formatYearMonth } from '@/lib/utils/dates';

import type { boothSchema } from './schemas/collections';
import type { z } from 'astro/zod';

/**
 * What I hand out at the booth on `personal` (#344): my words from `booth.yaml`, with the blanks filled in from the
 * profile and the certifications, and the short resume. Worked out at build time, so the browser gets only the result
 * and nothing at the booth can disagree with the rest of the site.
 */

/** One stop of my route: the short resume is a chart with a few of them. */
export interface Stop {
  when: string;
  where: string;
  what: string;
  points: string[];
}

export interface Booth {
  hello: { title: string; text: string };
  board: { label: string; text: string }[];
  /** Newest first, starting where I am now. */
  stops: Stop[];
  skills: string[];
  /** The certifications I have, by their short names. */
  certified: string[];
}

/** What a role or a school says at the booth; without it, it's in the full resume only. */
interface Says {
  start: string;
  end: string;
  booth?: { what: string; points: string[] } | undefined;
}

export interface BoothInput {
  booth: z.output<typeof boothSchema>;
  profile: { location: string; openToWork: boolean };
  experience: readonly { id: string; data: Says & { org: string } }[];
  education: readonly { id: string; data: Says & { school: string } }[];
  skills: readonly { id: string; data: { items: readonly { name: string }[] } }[];
  certifications: readonly { id: string; data: { name: string; status: 'issued' | 'in-progress' } }[];
}

/** `Jun to Dec 2025`, `May 2021 to Oct 2023`, or `Since Jan 2026`. */
function span(start: string, end: string): string {
  const from = formatYearMonth(start);
  if (end === 'present') return `Since ${from}`;
  if (end === start) return from;
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${sameYear ? from.slice(0, 3) : from} to ${formatYearMonth(end)}`;
}

/** The roles and schools that say something at the booth, by when each began, newest first. */
export function stopsOf(experience: BoothInput['experience'], education: BoothInput['education']): Stop[] {
  return [
    ...experience.map(({ data }) => ({ ...data, where: data.org })),
    ...education.map(({ data }) => ({ ...data, where: data.school })),
  ]
    .sort((a, b) => b.start.localeCompare(a.start))
    .flatMap(({ start, end, where, booth }) => (booth ? [{ when: span(start, end), where, ...booth }] : []));
}

/** `CKA`: the short name in a certificate's title, else its id. */
const shortName = ({ id, data }: BoothInput['certifications'][number]) =>
  /\((\w+)\)/.exec(data.name)?.[1] ?? id;

export function boothOf(input: BoothInput): Booth {
  const { booth, profile, experience, education, skills, certifications } = input;
  const known = new Set(skills.flatMap(({ data }) => data.items.map(({ name }) => name)));
  const unknown = booth.skills.find((skill) => !known.has(skill));
  if (unknown !== undefined) throw new Error(`booth: skill "${unknown}" is not in skills.yaml`);

  const named = (status: 'issued' | 'in-progress') =>
    certifications.filter(({ data }) => data.status === status).map(shortName);
  const certified = named('issued');
  const blanks: Record<string, string> = {
    location: profile.location,
    studying: named('in-progress').join(' and '),
    certified: certified.join(' and '),
  };
  /** The lines that hold now: a blank with nothing to fill it takes its line along. */
  const filled = <L extends { text: string; openToWork: boolean }>(lines: readonly L[]) =>
    lines
      .filter(({ openToWork }) => !openToWork || profile.openToWork)
      .filter(({ text }) => [...text.matchAll(/\{(\w+)\}/g)].every(([, blank = '']) => blanks[blank]))
      .map((line) => ({
        ...line,
        text: line.text.replace(/\{(\w+)\}/g, (_, blank: string) => blanks[blank] ?? ''),
      }));

  const now = filled(booth.now)
    .map(({ text }) => text)
    .join(', ');
  return {
    hello: booth.hello,
    board: filled(booth.board).map(({ label, text }) => ({ label, text })),
    stops: [
      ...(now === ''
        ? []
        : [
            {
              when: 'Now',
              where: profile.location,
              what: now.charAt(0).toUpperCase() + now.slice(1),
              points: [],
            },
          ]),
      ...stopsOf(experience, education),
    ],
    skills: booth.skills,
    certified,
  };
}
