import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(file, 'utf8');
const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const { ci } = JSON.parse(read('lighthouserc.json')) as {
  ci: { collect: { numberOfRuns: number; url: string[] } };
};

/**
 * Chrome's first two starts on a new CI machine are slow, and `/` is measured first (#413). A `collect` before the real
 * one takes those: `autorun` begins by deleting what it left.
 */
describe('Lighthouse never measures a cold start (#413)', () => {
  it('loads / before CI measures it, and throws that away', () => {
    const [warmUp = '', measured = '', ...rest] = (scripts.lhci ?? '').split(' && ');
    expect(rest).toEqual([]);
    expect(warmUp).toMatch(/^lhci collect /);
    expect(warmUp).toContain('--staticDistDir=./dist');
    expect(warmUp).toContain(`--url=${ci.collect.url[0] ?? ''}`);
    expect(measured).toBe('lhci autorun --collect.staticDistDir=./dist');
    expect(measured).not.toContain('additive');
  });

  it('does the same before the weekly production check, which is not counted as a visit either', () => {
    const workflow = read('.github/workflows/scheduled.yml');
    const warmUp = workflow.indexOf('lhci collect --url=${{ env.SITE_URL }}?count=off\n');
    expect(warmUp).toBeGreaterThan(-1);
    expect(warmUp).toBeLessThan(workflow.indexOf('lhci autorun --collect.url='));
  });

  it('takes three loads each time, more than the two that were slow', () => {
    expect(ci.collect.numberOfRuns).toBe(3);
    expect(`${scripts.lhci ?? ''}\n${read('.github/workflows/scheduled.yml')}`).not.toMatch(
      /numberOfRuns| -n /,
    );
  });
});
