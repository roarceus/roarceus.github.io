// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DESK_QUERY } from '@/components/ui/useDesk';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView, type PanelView } from '@/lib/commands/panel';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { runCommand, setRunContext } from '@/lib/state/run';
import { $insidePod } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { DetailPanel } from './DetailPanel';

const BASE = '/';
const STORY: ClusterSnapshot = {
  ...SNAPSHOT,
  projects: SNAPSHOT.projects.map((project) =>
    project.slug === 'asktrace'
      ? { ...project, story: ['askTRACE answers questions about course surveys.', '- Go services.'] }
      : project,
  ),
};
const about = panelView(STORY, undefined);
if (!about) throw new Error('no about view');
const INITIAL: PanelView = about;

function media({ desk }: { desk: boolean }) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desk && query === DESK_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: BASE });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $panel.set(undefined);
  $insidePod.set(undefined);
  $snapshot.set({ status: 'ready', data: STORY });
  $panelOpen.set(false);
  media({ desk: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const setup = () => render(<DetailPanel initial={INITIAL} base={BASE} />);
// The interior commands load a lazy chunk: wait for the run to finish, not just a tick.
const run = (line: string) =>
  act(async () => {
    await runCommand(line, 'chip');
  });
async function click(name: string) {
  const count = $terminal.get().entries.length;
  fireEvent.click(screen.getByRole('link', { name }));
  await waitFor(() => {
    expect($terminal.get().entries.length).toBe(count + 1);
  });
}
const title = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('DetailPanel inside a pod', () => {
  it('steps inside from the pod view, which only pods with a node offer', async () => {
    setup();
    await run('describe pod roarceus-github-io');
    expect(screen.queryByRole('link', { name: 'Step inside' })).toBeNull();
    await run('describe pod asktrace');
    await click('Step inside');
    expect($insidePod.get()).toBe('asktrace');
    expect(screen.getByText(/^describe pod\/asktrace\s+container main$/)).toBeTruthy();
    expect(title()).toBe('askTRACE');
    expect(screen.getByText('asktrace:2025')).toBeTruthy();
  });

  it('takes focus when a keyboard press replaces the link that had it (WCAG 2.4.3, #264)', async () => {
    setup();
    await run('describe pod asktrace');
    screen.getByRole('link', { name: 'Step inside' }).focus();
    // Firefox gives a link pressed with Enter a click count of 1, as a mouse click has.
    const count = $terminal.get().entries.length;
    fireEvent.click(screen.getByRole('link', { name: 'Step inside' }), { detail: 1 });
    await waitFor(() => {
      expect($terminal.get().entries.length).toBe(count + 1);
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Details' }));
    });
  });

  it('leaves focus where the result moved it, as the contact form does', async () => {
    setup();
    await run('describe pod asktrace');
    const field = document.body.appendChild(document.createElement('input'));
    const link = screen.getByRole('link', { name: 'Step inside' });
    // happy-dom has no layout: a link that is gone has no offset parent in a browser.
    Object.defineProperty(link, 'offsetParent', { value: null });
    link.focus();
    const stop = $insidePod.listen(() => {
      field.focus();
    });
    await click('Step inside');
    await act(async () => Promise.resolve());
    expect(document.activeElement).toBe(field);
    stop();
    field.remove();
  });

  it('leaves focus alone after a mouse click, so Space still pages the terminal', async () => {
    setup();
    await run('describe pod asktrace');
    fireEvent.click(screen.getByRole('link', { name: 'Step inside' }), { detail: 1 });
    await waitFor(() => {
      expect(title()).toBe('askTRACE');
      expect($insidePod.get()).toBe('asktrace');
    });
    expect(document.activeElement).toBe(document.body);
  });

  it('opens each resource from the container view, and the ConfigMap keys light a skill', async () => {
    setup();
    await run('exec -it asktrace -- sh');
    await click('ConfigMap');
    expect(title()).toBe('ConfigMap: the stack');
    expect(screen.getByText('click a key to find it across the cluster')).toBeTruthy();
    // YAML keys in the accent, values plain.
    expect(screen.getByText('  go:', { normalizer: (text) => text }).className).toContain('text-accent-soft');
    await run('exec -it asktrace -- sh');
    await click('Service');
    expect(title()).toBe('Service: endpoints');
    const forward = screen.getByRole('link', { name: 'port-forward' });
    expect(forward.getAttribute('href')).toBe('https://github.com/trace-survey-analysis');
    expect(forward.getAttribute('target')).toBe('_blank');
    expect(forward.getAttribute('rel')).toBe('noopener noreferrer');
    await run('exec -it asktrace -- sh');
    await click('Events');
    expect(title()).toBe('Events');
    expect(screen.getByText('assigned to northeastern')).toBeTruthy();
    await run('exec -it asktrace -- sh');
    await click('ConfigMap');
    await click('skill=go');
    expect($insidePod.get()).toBeUndefined();
  });

  it('decodes the Secret into its story, each paragraph with the rule', async () => {
    setup();
    await run('exec -it asktrace -- sh');
    await click('Secret');
    expect(title()).toBe('Secret: the story');
    await click('Decode (base64 -d)');
    expect(screen.getByText('get secret asktrace-story | base64 -d')).toBeTruthy();
    const story = screen.getByText('askTRACE answers questions about course surveys.');
    expect(story.className).toContain('border-sec');
    expect(screen.getByText('- Go services.')).toBeTruthy();
  });

  it('shows the pod again after exit', async () => {
    setup();
    await run('exec -it asktrace -- sh');
    await run('exit');
    expect(screen.getByText('describe pod/asktrace')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Step inside' })).toBeTruthy();
  });

  it('shows the view, not the lines, in the phone window', async () => {
    media({ desk: false });
    setup();
    await run('exec -it asktrace -- sh');
    expect(title()).toBe('askTRACE');
    expect(screen.queryByText(/you are inside the pod/)).toBeNull();
  });
});
