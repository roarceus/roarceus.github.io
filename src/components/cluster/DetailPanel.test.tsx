// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actAsync } from '@/components/terminal/test-utils';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView } from '@/lib/commands/panel';
import type { PanelTarget } from '@/lib/commands/types';
import { chaosSteps } from '@/lib/game/steps';
import { play, resetGame } from '@/lib/state/game';
import { $panel, $panelOpen, closePanel, hideDetails } from '@/lib/state/panel';
import { printToTerminal, runCommand, seedTerminal, setRunContext } from '@/lib/state/run';
import { $insidePod, $intro, $sceneMode } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';
import { DESK_QUERY } from '@/lib/utils/screen';

import { DetailPanel } from './DetailPanel';

const BASE = '/pr-preview/pr-9/';
// The server renders the about view (#143): nothing is selected at first.
const view = panelView(SNAPSHOT, undefined);
if (!view) throw new Error('no about view');
const INITIAL = view;

/** The one-screen layout, or the phone page. */
function media({ desk }: { desk: boolean }) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desk && query === DESK_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

/** happy-dom does no layout: give the paged box a fixed size and a content height. */
function size(box: HTMLElement, scrollHeight: number) {
  Object.defineProperty(box, 'clientHeight', { configurable: true, value: 100 });
  Object.defineProperty(box, 'scrollHeight', { configurable: true, value: scrollHeight });
}

beforeEach(() => {
  setRunContext({ build: { version: '0.4.0', commit: 'abc1234' }, base: BASE });
  $terminal.set({ entries: [], history: [], announcement: '' });
  $panel.set(undefined);
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  // Open, as after a first selection; the folding tests start folded.
  $panelOpen.set(true);
  media({ desk: true });
});

afterEach(() => {
  cleanup();
  resetGame();
  vi.unstubAllGlobals();
});

const setup = () => render(<DetailPanel initial={INITIAL} base={BASE} />);
const show = (target: PanelTarget) => {
  act(() => {
    $panel.set({ target, id: 0 });
  });
};
const select = (kind: 'node' | 'pod' | 'component' | 'certificate' | 'achievement', name: string) => {
  show({ kind, name });
};
/** Runs a command the way a click does and waits for it. */
const run = (line: string) =>
  actAsync(() => {
    void runCommand(line, 'chip');
  });
const lastInput = () => $terminal.get().entries.at(-1)?.input;
/** The view's `kv` rows (a `dl`), as key and value text pairs. */
const kv = () =>
  [...document.querySelectorAll('dl dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);

describe('DetailPanel', () => {
  it('opens on the home view: who I am, my status, the counts, and my profiles', () => {
    setup();
    expect(screen.getByText('cluster-info')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Sohan Patil' })).toBeTruthy();
    expect(screen.getByText('I build platforms. Software Engineer, Boston, MA.')).toBeTruthy();
    expect(kv()).toEqual([
      ['Status', 'Open to work'],
      ['Nodes', '2 Ready, 0 cordoned'],
      ['Pods', `${String(SNAPSHOT.projects.length)} projects`],
      ['GitHub', 'github.com/roarceus'],
      ['LinkedIn', 'linkedin.com/in/sohan'],
      ['Version', 'v0.4.0'],
    ]);
    const github = screen.getByRole('link', { name: 'github.com/roarceus' });
    expect(github.getAttribute('href')).toBe('https://github.com/roarceus');
    expect(github.getAttribute('target')).toBe('_blank');
    expect(github.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'linkedin.com/in/sohan' }).getAttribute('rel')).toBe(
      'noopener noreferrer',
    );
    expect(screen.getByText(/Click one, or step inside a pod to see its config/)).toBeTruthy();
  });

  it('links the privacy page from the about view, since `/` has no footer (#305)', () => {
    setup();
    expect(screen.getByRole('link', { name: 'Privacy' }).getAttribute('href')).toMatch(/\/privacy\/$/);
    select('node', 'mastercontrol');
    expect(screen.queryByRole('link', { name: 'Privacy' })).toBeNull();
  });

  it('goes back to the about view when the panel clears', () => {
    setup();
    select('node', 'mastercontrol');
    expect(screen.getByText('describe node/mastercontrol')).toBeTruthy();
    act(() => {
      $panel.set(undefined);
    });
    expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
  });

  it('hydrates with the server view even when a deep link selected something first', async () => {
    const html = renderToString(<DetailPanel initial={INITIAL} base={BASE} />);
    const container = document.createElement('div');
    container.append(document.createRange().createContextualFragment(html));
    document.body.append(container);
    // The terminal island hydrated first and ran `?run=kubectl describe pod asktrace`.
    $panel.set({ target: { kind: 'pod', name: 'asktrace' }, id: 0 });
    const errors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(container, <DetailPanel initial={INITIAL} base={BASE} />, {
          onRecoverableError: (error) => errors.push(error),
        });
        await Promise.resolve();
      });
      expect(errors).toEqual([]);
      // Right after hydration it shows what was selected.
      expect(container.textContent).toContain('describe pod/asktrace');
    } finally {
      act(() => {
        root?.unmount();
      });
      container.remove();
    }
  });

  it('describes a node: its counts, entries newest first, awards, and pods that run', async () => {
    const achievements = SNAPSHOT.achievements.map((a) => ({ ...a, node: 'northeastern' }));
    act(() => {
      $snapshot.set({ status: 'ready', data: { ...SNAPSHOT, achievements } });
    });
    setup();
    select('node', 'northeastern');
    expect(screen.getByText('describe node/northeastern')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Northeastern University' })).toBeTruthy();
    expect(kv()).toEqual([
      ['Labels', 'role=education,teaching'],
      ['Pods', '1'],
      ['Awards', '1'],
    ]);
    expect(screen.getByText('Master of Science, Information Systems')).toBeTruthy();
    expect(screen.getByText('Jan 2026 - Apr 2026')).toBeTruthy();
    expect(screen.getByText('Helped students ship cloud apps.')).toBeTruthy();
    expect(screen.getByText('- Ran labs.')).toBeTruthy();
    expect(screen.getByText('awards')).toBeTruthy();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'Hackathon win' }));
    });
    expect(lastInput()).toBe('kubectl describe achievement hackathon-win');
  });

  it('prints <none> for a node with no pods and leaves out its pods heading', () => {
    const nodes = SNAPSHOT.nodes.map((n) => (n.name === 'mastercontrol' ? { ...n, pods: [] } : n));
    act(() => {
      $snapshot.set({ status: 'ready', data: { ...SNAPSHOT, nodes } });
    });
    setup();
    select('node', 'mastercontrol');
    expect(kv()).toEqual([
      ['Labels', 'role=work'],
      ['Pods', '<none>'],
      ['Awards', '<none>'],
    ]);
    expect(screen.queryByText('pods')).toBeNull();
    expect(screen.queryByText('awards')).toBeNull();
  });

  it('runs a pod of the selected node in place', async () => {
    setup();
    select('node', 'mastercontrol');
    expect(screen.queryByText('awards')).toBeNull();
    expect(screen.getByText('pods')).toBeTruthy();
    const pod = screen.getByRole('link', { name: 'deployment-gating-bot' });
    await actAsync(() => {
      fireEvent.click(pod);
    });
    expect(lastInput()).toBe('kubectl describe pod deployment-gating-bot');
    expect(screen.getByText('describe pod/deployment-gating-bot')).toBeTruthy();
  });

  it('describes a pod: tagline, kv, links in a new tab, and skill chips that run', async () => {
    setup();
    select('pod', 'asktrace');
    expect(screen.getByText('describe pod/asktrace')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'askTRACE' })).toBeTruthy();
    expect(screen.getByText('Course survey insights: Kafka, GKE, and RAG.')).toBeTruthy();
    expect(kv()).toEqual([
      ['Node', 'northeastern'],
      ['Status', 'Completed'],
      ['Started', 'Jan 2025'],
      ['Finished', 'Apr 2025'],
      ['Links', 'Source on GitHub'],
    ]);
    const source = screen.getByRole('link', { name: 'Source on GitHub' });
    expect(source.getAttribute('href')).toBe('https://github.com/trace-survey-analysis');
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText('labels')).toBeTruthy();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'skill=kafka' }));
    });
    expect(lastInput()).toBe('kubectl get pods -l skill=kafka');
  });

  it("shows a pod's game phase in its status", async () => {
    setup();
    select('pod', 'asktrace');
    await actAsync(() => {
      void play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    });
    expect(kv()).toContainEqual(['Status', 'CrashLoopBackOff']);
  });

  it("lists a node's pod in its game phase, in the failed tone", async () => {
    setup();
    select('node', 'northeastern');
    await actAsync(() => {
      void play([{ kind: 'phase', slug: 'asktrace', phase: 'CrashLoopBackOff' }]);
    });
    expect(screen.getByText('CrashLoopBackOff').className).toContain('text-status-failed');
  });

  it('describes a control plane component with its kv and sentence', () => {
    setup();
    select('component', 'etcd-control-plane');
    expect(screen.getByText('describe pod/etcd-control-plane -n kube-system')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'etcd' })).toBeTruthy();
    expect(kv()).toEqual([
      ['Namespace', 'kube-system'],
      ['Status', 'Running'],
      ['Node', 'control-plane'],
    ]);
    expect(screen.getByText(/Stores the cluster state/)).toBeTruthy();
  });

  it('describes a certificate with its issuer, readiness, status, and credential link', () => {
    setup();
    select('certificate', 'aws-saa');
    expect(screen.getByText('describe certificate/aws-saa')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'AWS Solutions Architect' })).toBeTruthy();
    expect(kv()).toEqual([
      ['Issuer', 'AWS'],
      ['Ready', 'True'],
      ['Status', 'issued'],
      ['Links', 'Verify credential'],
    ]);
    const verify = screen.getByRole('link', { name: 'Verify credential' });
    expect(verify.getAttribute('href')).toBe('https://example.com/badges/aws-saa');
    expect(verify.getAttribute('target')).toBe('_blank');
    expect(screen.getByText(/cert-manager keeps them as Secrets/)).toBeTruthy();
    select('certificate', 'cka');
    expect(kv()).toContainEqual(['Ready', 'False (in progress)']);
  });

  it('describes an achievement with its org, date, node, links, and summary', () => {
    const achievements = SNAPSHOT.achievements.map((a) => ({
      ...a,
      node: 'northeastern',
      link: 'https://example.com/win',
    }));
    act(() => {
      $snapshot.set({ status: 'ready', data: { ...SNAPSHOT, achievements } });
    });
    setup();
    select('achievement', 'hackathon-win');
    expect(screen.getByText('describe achievement/hackathon-win')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Hackathon win' })).toBeTruthy();
    expect(kv()).toEqual([
      ['Org', 'NEU'],
      ['Date', 'Feb 2025'],
      ['Node', 'northeastern'],
      ['Links', 'Details'],
    ]);
    expect(screen.getByText('Won it.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Details' });
    expect(link.getAttribute('href')).toBe('https://example.com/win');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('loads the contact manifest on demand', async () => {
    setup();
    await actAsync(() => {
      void runCommand('kubectl apply -f contact.yaml', 'chip');
    });
    expect(await screen.findByRole('form', { name: 'Contact manifest' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Send a message' })).toBeTruthy();
    expect(screen.getByText('apply -f contact.yaml')).toBeTruthy();
  });

  it('has no footer: no Copy link and no pager while the view fits', () => {
    setup();
    select('pod', 'asktrace');
    expect(screen.queryByRole('button', { name: /copy link/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  it('plays the turn of the lighthouse again from the about view, but not on the 2D map or inside a pod (#362)', () => {
    $sceneMode.set({ mode: '2d' });
    $panelOpen.set(true);
    setup();
    expect(screen.queryByRole('button', { name: 'Show me around' })).toBeNull();
    act(() => {
      $sceneMode.set({ mode: '3d' });
      $insidePod.set('asktrace');
    });
    expect(screen.queryByRole('button', { name: 'Show me around' })).toBeNull();
    act(() => {
      $insidePod.set(undefined);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show me around' }));
    expect($intro.get()).toBe('turn');
    expect($panelOpen.get()).toBe(false);
    $intro.set(undefined);
    $sceneMode.set({ mode: '2d' });
  });

  describe('list views (inventory §3)', () => {
    it('opens the experience list for get nodes, each entry running its node', async () => {
      setup();
      await run('kubectl get nodes');
      expect(screen.getByText('get nodes')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Experience and education' })).toBeTruthy();
      // A heading per group, in one block with its first row, so no page of a phone ends with it (#401).
      const groups = screen.getAllByRole('heading', { level: 3 });
      expect(groups.map((heading) => heading.textContent)).toEqual(['Experience', 'Education']);
      expect(groups.map((heading) => heading.parentElement?.querySelector('a')?.textContent)).toEqual([
        'DevOps Engineer (Co-op)',
        'Master of Science, Information Systems',
      ]);
      expect(screen.getByText('Jan 2024 - Apr 2026').parentElement?.textContent).toContain(
        'Northeastern University',
      );
      expect(screen.getAllByText('Northeastern University')).toHaveLength(2);
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'DevOps Engineer (Co-op)' }));
      });
      expect(lastInput()).toBe('kubectl describe node mastercontrol');
    });

    it('keeps two roles with the same title apart', () => {
      const [role] = SNAPSHOT.experience;
      if (!role) throw new Error('fixture');
      const again = { ...role, name: 'newer', org: 'Newer Co', node: 'northeastern' };
      $snapshot.set({ status: 'ready', data: { ...SNAPSHOT, experience: [role, again] } });
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      setup();
      show({ kind: 'experience' });
      expect(screen.getByText('Newer Co')).toBeTruthy();
      expect(error).not.toHaveBeenCalled();
      error.mockRestore();
    });

    it("marks a cordoned node's entries", () => {
      $snapshot.set({
        status: 'ready',
        data: { ...SNAPSHOT, nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: true })) },
      });
      setup();
      show({ kind: 'experience' });
      expect(screen.getByText('MasterControl, cordoned')).toBeTruthy();
    });

    it('lists projects as pods with their phase, each running its describe', async () => {
      setup();
      await run('kubectl get pods');
      expect(screen.getByText('get pods -n projects')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Projects' })).toBeTruthy();
      expect(screen.getByText('Running').className).toContain('text-status-running');
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'asktrace' }));
      });
      expect(lastInput()).toBe('kubectl describe pod asktrace');
    });

    it('shows skills as bars that light up a skill', async () => {
      setup();
      await run('kubectl top skills');
      expect(screen.getByRole('heading', { name: 'Skills' })).toBeTruthy();
      expect(screen.getByText('Click a skill to light up every project that used it.')).toBeTruthy();
      expect(screen.getByText('Cloud')).toBeTruthy();
      expect(screen.getByText('4/5')).toBeTruthy();
      const aws = screen.getByRole('link', { name: 'AWS 4/5' });
      // Skills are config, so their bars are its color: orange is only the visitor's (ADR 0014).
      expect(aws.querySelector('[style]')?.classList).toContain('bg-cfg');
      await actAsync(() => {
        fireEvent.click(aws);
      });
      expect(lastInput()).toBe('kubectl get pods -l skill=aws');
      expect(screen.getByRole('heading', { name: 'AWS' })).toBeTruthy();
    });

    it('shows a skill with its category, level, and pods', async () => {
      setup();
      await run('kubectl get pods -l skill=kafka');
      expect(screen.getByText('get pods -l skill=kafka')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'kafka' })).toBeTruthy();
      const facts = document.querySelector('dl');
      expect(facts?.textContent).toBe('Category-Levelnot ratedUsed in1 project');
      expect(screen.getByRole('link', { name: 'asktrace' })).toBeTruthy();
    });

    it('lists certificates with their status, running each describe', async () => {
      setup();
      await run('kubectl get certificates');
      expect(screen.getByRole('heading', { name: 'Certifications' })).toBeTruthy();
      expect(screen.getByText('issued').className).toContain('text-status-running');
      expect(screen.getAllByText('in-progress')[0]?.className).toContain('text-status-pending');
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'CKAD' }));
      });
      expect(lastInput()).toBe('kubectl describe certificate ckad');
    });

    it('lists achievements with their org and month', async () => {
      setup();
      await run('kubectl get achievements');
      expect(screen.getByRole('heading', { name: 'Achievements' })).toBeTruthy();
      expect(screen.getByText('NEU, Feb 2025')).toBeTruthy();
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'Hackathon win' }));
      });
      expect(lastInput()).toBe('kubectl describe achievement hackathon-win');
    });

    it('lists updates newest first with their dates', async () => {
      setup();
      await run('kubectl logs updates');
      expect(screen.getByRole('heading', { name: 'Updates' })).toBeTruthy();
      const dates = screen.getAllByText(/^\d{4}-\d{2}-\d{2}$/).map((node) => node.textContent);
      expect(dates).toEqual(['2026-11-20', '2026-10-01']);
    });

    it('prints a muted No resources found line under an empty list', () => {
      act(() => {
        $snapshot.set({ status: 'ready', data: { ...SNAPSHOT, projects: [], updates: [] } });
      });
      setup();
      show({ kind: 'projects' });
      expect(screen.getByRole('heading', { name: 'Projects' })).toBeTruthy();
      expect(screen.getByText('No resources found in projects namespace.').className).toContain(
        'text-text-muted',
      );
      show({ kind: 'updates' });
      expect(screen.getByText('No resources found in default namespace.').className).toContain(
        'text-text-muted',
      );
    });
  });

  describe('on the one-screen desktop layout', () => {
    it('pages long details instead of scrolling, and a new item opens on page 1', () => {
      setup();
      const box = screen.getByTestId('panel-pages');
      size(box, 250);
      select('pod', 'asktrace');
      expect(screen.getByText('1 / 3')).toBeTruthy();
      // Focus on the pager itself (outside the paged content) never turns the page.
      const next = screen.getByRole('button', { name: 'Next' });
      next.getBoundingClientRect = () => ({ top: 300, bottom: 344 }) as DOMRect;
      fireEvent.focus(next);
      expect(screen.getByText('1 / 3')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText('2 / 3')).toBeTruthy();
      expect(box.scrollTop).toBeGreaterThan(0);
      select('node', 'northeastern');
      expect(screen.getByText('1 / 3')).toBeTruthy();
      expect(box.scrollTop).toBe(0);
    });

    it('lets Space type in a paged form, and turns to the page of a focused field', async () => {
      setup();
      const box = screen.getByTestId('panel-pages');
      size(box, 250);
      await actAsync(() => {
        void runCommand('kubectl apply -f contact.yaml', 'chip');
      });
      const message = await screen.findByLabelText('message:');
      expect(screen.getByText('1 / 3')).toBeTruthy();
      expect(fireEvent.keyDown(message, { key: ' ' })).toBe(true);
      expect(screen.getByText('1 / 3')).toBeTruthy();

      message.getBoundingClientRect = () => ({ top: 150, bottom: 222 }) as DOMRect;
      fireEvent.focus(message);
      expect(screen.getByText('2 / 3')).toBeTruthy();
    });

    it('shows no pager when the details fit', () => {
      setup();
      size(screen.getByTestId('panel-pages'), 100);
      select('pod', 'asktrace');
      expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    });
  });

  describe('folding on the desk', () => {
    beforeEach(() => {
      $panelOpen.set(false);
      $selection.set(undefined);
    });
    afterEach(() => {
      document.body.replaceChildren();
    });

    const card = () => document.querySelector<HTMLElement>('[data-details]');
    const showButton = () => screen.getByRole('button', { name: 'Show details' });
    const hideButton = () => screen.getByRole('button', { name: 'Hide' });

    it('has no Show details with nothing to go back to (#359)', async () => {
      const heading = document.body.appendChild(document.createElement('h1'));
      Object.assign(heading, { id: 'cluster-heading', tabIndex: -1 });
      setup();
      const none = () => {
        expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
      };
      none();
      await run('kubectl cluster-info');
      hideButton().focus();
      fireEvent.click(hideButton());
      expect(card()?.hidden).toBe(true);
      none();
      // The button that had the focus is gone, and so is its other half.
      expect(document.activeElement).toBe(heading);
    });

    it('has no Show details after the contact form, which has a button of its own (#385)', async () => {
      const heading = document.body.appendChild(document.createElement('h1'));
      Object.assign(heading, { id: 'cluster-heading', tabIndex: -1 });
      setup();
      await run('kubectl describe pod asktrace');
      await run('kubectl apply -f contact.yaml');
      hideButton().focus();
      fireEvent.click(hideButton());
      expect(card()?.hidden).toBe(true);
      expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
      expect(document.activeElement).toBe(heading);
    });

    it('moves no focus for a mouse or a finger, or the next key would draw a ring (#385)', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      // Safari gives a click's focus to the card, not to the button.
      for (const clicked of [hideButton(), card()]) {
        act(() => clicked?.focus());
        fireEvent.click(hideButton(), { detail: 1 });
        expect(card()?.hidden).toBe(true);
        expect(document.activeElement).not.toBe(showButton());
        act(() => {
          showButton().focus();
        });
        fireEvent.click(showButton(), { detail: 1 });
        expect(card()?.hidden).toBe(false);
        expect(document.activeElement).not.toBe(hideButton());
      }
    });

    it('starts folded, hidden and not only out of sight, with a button that says so', async () => {
      setup();
      expect(card()?.hidden).toBe(true);
      await run('kubectl describe pod asktrace');
      fireEvent.click(hideButton());
      expect(showButton().getAttribute('aria-expanded')).toBe('false');
      expect(showButton().getAttribute('aria-controls')).toBe(card()?.id);
      expect(renderToString(<DetailPanel initial={INITIAL} base={BASE} />)).toMatch(
        /<section[^>]* hidden=""/,
      );
    });

    it('unfolds and folds with its buttons, and focus goes from one to the other', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      fireEvent.click(hideButton());
      showButton().focus();
      fireEvent.click(showButton());
      expect(card()?.hidden).toBe(false);
      expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
      expect(hideButton().getAttribute('aria-expanded')).toBe('true');
      expect(hideButton().getAttribute('aria-controls')).toBe(card()?.id);
      expect(document.activeElement).toBe(hideButton());
      fireEvent.click(hideButton());
      expect(card()?.hidden).toBe(true);
      expect(document.activeElement).toBe(showButton());
    });

    it('opens for a selection without taking focus', async () => {
      setup();
      const prompt = document.body.appendChild(document.createElement('input'));
      prompt.focus();
      await run('kubectl describe pod asktrace');
      expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
      expect(document.activeElement).toBe(prompt);
    });

    it('keeps the selection and its view on Hide', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      fireEvent.click(hideButton());
      expect($selection.get()).toEqual({ kind: 'pod', name: 'asktrace' });
      fireEvent.click(showButton());
      expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
    });

    it('keeps focus when something else closes it around the focused control', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      screen.getAllByRole('link')[0]?.focus();
      act(() => {
        hideDetails();
      });
      expect(document.activeElement).toBe(showButton());
      // Back at the start there's nothing to show again (#359).
      const heading = document.body.appendChild(document.createElement('h1'));
      Object.assign(heading, { id: 'cluster-heading', tabIndex: -1 });
      act(() => {
        closePanel();
      });
      expect(document.activeElement).toBe(heading);
    });

    it('leaves focus alone once the visitor moved on from a link its view lost', async () => {
      setup();
      await run('kubectl get nodes');
      screen.getAllByRole('link')[0]?.focus();
      // The new view takes the focused link away, and no blur says so.
      await run('kubectl describe pod asktrace');
      const prompt = document.body.appendChild(document.createElement('input'));
      prompt.focus();
      act(() => {
        closePanel();
      });
      expect(document.activeElement).toBe(prompt);
      prompt.remove();
    });

    it('measures its pages again when it opens', async () => {
      setup();
      const box = screen.getByTestId('panel-pages');
      size(box, 100);
      await run('kubectl describe pod asktrace');
      expect(screen.queryByText('1 / 3')).toBeNull();
      fireEvent.click(hideButton());
      size(box, 250);
      fireEvent.click(showButton());
      expect(screen.getByText('1 / 3')).toBeTruthy();
    });
  });

  describe('on phones, in its window', () => {
    let opener: HTMLButtonElement;

    beforeEach(() => {
      media({ desk: false });
      $panelOpen.set(false);
      opener = document.createElement('button');
      const heading = document.createElement('h1');
      heading.id = 'cluster-heading';
      heading.tabIndex = -1;
      document.body.append(opener, heading);
    });

    afterEach(() => {
      document.body.replaceChildren();
    });

    const details = () => screen.getByRole('region', { name: 'Details' });
    const close = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    };

    it('takes focus as it opens, and gives it back to what opened it', async () => {
      setup();
      opener.focus();
      await run('kubectl cluster-info');
      expect(document.activeElement).toBe(details());
      close();
      expect($panelOpen.get()).toBe(false);
      expect(document.activeElement).toBe(opener);
    });

    it('keeps what is selected as it closes, so a tour goes on from there', async () => {
      setup();
      await run('kubectl describe node mastercontrol');
      close();
      expect($panelOpen.get()).toBe(false);
      expect($selection.get()).toEqual({ kind: 'node', name: 'mastercontrol' });
      expect($panel.get()?.target).toEqual({ kind: 'node', name: 'mastercontrol' });
      await run('kubectl describe node mastercontrol');
      expect($panelOpen.get()).toBe(true);
    });

    it('gives focus to the cluster heading when what opened it cannot take it', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      opener.focus();
      await run('kubectl top skills');
      expect(document.activeElement).toBe(details());
      opener.remove();
      close();
      expect(document.activeElement?.id).toBe('cluster-heading');
    });

    it('leaves focus on a control inside it', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      const link = screen.getAllByRole('link')[0];
      link?.focus();
      act(() => {
        printToTerminal('kubectl apply -f contact.yaml', [{ text: 'contactmessage.v1/sohan created' }]);
      });
      expect(document.activeElement).not.toBe(details());
    });

    it('pages long details', async () => {
      setup();
      size(screen.getByTestId('panel-pages'), 250);
      await run('kubectl describe pod asktrace');
      expect(screen.getByText('1 / 3')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByText('2 / 3')).toBeTruthy();
    });

    it('has no Show or Hide button', async () => {
      setup();
      await run('kubectl describe pod asktrace');
      expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
      close();
      expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
    });

    it('keeps the about view until a command runs, then shows the latest result', async () => {
      seedTerminal('kubectl cluster-info', { kind: 'lines', about: true, lines: [{ text: 'seeded' }] });
      setup();
      expect(screen.getByRole('heading', { name: 'Sohan Patil', hidden: true })).toBeTruthy();
      await run('kubectl get componentstatuses');
      expect(screen.getByText('$ kubectl get componentstatuses')).toBeTruthy();
      expect(screen.getByRole('table', { name: 'kubectl get componentstatuses' })).toBeTruthy();
    });

    it('shows a list as its view, not the table', async () => {
      setup();
      await run('get nodes');
      expect(screen.getByRole('heading', { name: 'Experience and education' })).toBeTruthy();
      expect(screen.queryByText('$ kubectl get nodes')).toBeNull();
    });

    it('shows cluster-info as the about view, not its terminal lines', async () => {
      setup();
      await actAsync(() => {
        void runCommand('kubectl describe pod asktrace', 'chip');
      });
      await actAsync(() => {
        void runCommand('kubectl cluster-info', 'chip');
      });
      expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
      expect(screen.queryByText('$ kubectl cluster-info')).toBeNull();
    });

    it("shows a game command's lines, though its pod's panel opened with it (design §5)", () => {
      setup();
      act(() => {
        const result = {
          kind: 'lines' as const,
          lines: [{ text: 'chaos: asktrace is in CrashLoopBackOff', tone: 'error' as const }],
          game: chaosSteps('asktrace'),
        };
        $terminal.set({
          entries: [{ id: 7, input: 'kubectl chaos start', source: 'chip', result }],
          history: [],
          announcement: '',
        });
        $panel.set({ target: { kind: 'pod', name: 'asktrace' }, id: 7 });
        $panelOpen.set(true);
      });
      expect(screen.getByText('chaos: asktrace is in CrashLoopBackOff')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: 'askTRACE' })).toBeNull();
    });

    it('shows a describe result as the usual details', async () => {
      setup();
      await actAsync(() => {
        void runCommand('kubectl describe pod asktrace', 'chip');
      });
      expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
    });

    it('shows the contact manifest in the window, not the terminal echo', async () => {
      setup();
      await actAsync(() => {
        void runCommand('kubectl apply -f contact.yaml', 'chip');
      });
      expect(await screen.findByRole('form', { name: 'Contact manifest' })).toBeTruthy();
      expect(screen.queryByText(/is open in the details panel/)).toBeNull();
      // What the form prints never swaps the form away.
      act(() => {
        printToTerminal('kubectl apply -f contact.yaml', [{ text: 'contactmessage.v1/sohan created' }]);
      });
      expect(screen.getByRole('form', { name: 'Contact manifest' })).toBeTruthy();
    });

    it("shows the form's result when the visitor has moved on to other output", async () => {
      setup();
      await run('kubectl apply -f contact.yaml');
      await run('kubectl describe pod asktrace');
      await run('kubectl get componentstatuses');
      act(() => {
        printToTerminal('kubectl apply -f contact.yaml', [{ text: 'contactmessage.v1/sohan created' }]);
      });
      expect(screen.getByText('contactmessage.v1/sohan created')).toBeTruthy();
    });
  });
});
