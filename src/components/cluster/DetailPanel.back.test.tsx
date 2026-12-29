// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actAsync } from '@/components/terminal/test-utils';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView } from '@/lib/commands/panel';
import { resetGame } from '@/lib/state/game';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { runCommand, setRunContext } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';
import { DESK_QUERY } from '@/lib/utils/screen';

import { DetailPanel } from './DetailPanel';

/** The way back from what a list opened (#380): a line of its own on top, which names the list. */

const BASE = '/pr-preview/pr-9/';
const initial = panelView(SNAPSHOT, undefined);
if (!initial) throw new Error('no about view');

/** The fixtures rate no skill that a project used, so this one is added. */
const DATA = {
  ...SNAPSHOT,
  skills: [...SNAPSHOT.skills, { category: 'Streaming', items: [{ name: 'Kafka', level: 3 }] }],
};
const project = { slug: 'asktrace', name: 'askTRACE' };

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: BASE });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: DATA });
  $panelOpen.set(true);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === DESK_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  render(<DetailPanel initial={initial} base={BASE} />);
});

afterEach(() => {
  cleanup();
  resetGame();
  vi.unstubAllGlobals();
});

const run = (line: string) =>
  actAsync(() => {
    void runCommand(line, 'chip');
  });
const click = (name: string | RegExp) =>
  actAsync(() => {
    fireEvent.click(screen.getByRole('link', { name }));
  });
const back = () => screen.queryByRole('link', { name: /^Back to / })?.textContent;
const title = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('the way back to a list', () => {
  it('goes from a skill back to the skills, and from a project back to the skill', async () => {
    await run('kubectl top skills');
    expect(back()).toBeUndefined();

    await click(/^Kafka/);
    expect(title()).toBe('Kafka');
    expect(back()).toContain('Skills');

    await click(project.slug);
    expect(title()).toBe(project.name);
    expect(back()).toContain('Kafka');

    await click(/^Back to /);
    expect(title()).toBe('Kafka');
    expect(back()).toContain('Skills');

    await click(/^Back to /);
    expect(title()).toBe('Skills');
    expect(back()).toBeUndefined();
  });

  it.each([
    ['kubectl get certificates', SNAPSHOT.certifications[0]?.name, 'Certifications'],
    ['kubectl get achievements', SNAPSHOT.achievements[0]?.title, 'Achievements'],
    ['kubectl get pods -n projects', project.slug, 'Projects'],
  ])('leads back to the list of %s', async (command, row = '', list) => {
    await run(command);
    await click(row);
    expect(back()).toContain(list);
    await click(/^Back to /);
    expect(title()).toBe(list);
  });

  it('has none for what a command, a chip, or the map opened', async () => {
    await run('kubectl top skills');
    await click(/^Kafka/);
    await run(`kubectl describe pod ${project.slug}`);
    expect(back()).toBeUndefined();
  });

  it('keeps it while the same view stays: an error, or a command on the project itself', async () => {
    await run('kubectl get pods -n projects');
    await click(project.slug);
    await run('kubectl nope');
    expect(back()).toContain('Projects');
    await run(`kubectl describe pod ${project.slug}`);
    expect(back()).toContain('Projects');
  });

  it('comes back to the page of the list it left', async () => {
    const box = screen.getByTestId('panel-pages');
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 100 });
    Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 250 });
    await run('kubectl top skills');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('2 / 3')).toBeTruthy();
    await click(/^Kafka/);
    expect(screen.getByText('1 / 3')).toBeTruthy();
    await click(/^Back to /);
    expect(title()).toBe('Skills');
    expect(screen.getByText('2 / 3')).toBeTruthy();
  });
});
