// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actAsync } from '@/components/terminal/test-utils';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import { panelView, type PanelView } from '@/lib/commands/panel';
import type { PanelTarget } from '@/lib/commands/types';
import { $panel } from '@/lib/state/panel';
import { runCommand, seedTerminal, setRunContext } from '@/lib/state/run';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

import { DetailPanel } from './DetailPanel';

const BASE = '/pr-preview/pr-9/';
// The server renders the about view (#143): nothing is selected at first.
const view = panelView(SNAPSHOT, undefined);
if (!view) throw new Error('no about view');
const INITIAL: PanelView = view;

/** Which media queries match: the one-screen layout (`desk`) and phones (below 768px). */
function media({ desk = false, phone = false }: { desk?: boolean; phone?: boolean }) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('43.75rem') ? desk : query.includes('max-width') ? phone : false,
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
  media({});
});

afterEach(() => {
  cleanup();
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

describe('DetailPanel', () => {
  it('opens on the about view: who I am, my status, and the cluster counts', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'cluster-info' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
    expect(screen.getByText('I build platforms.')).toBeTruthy();
    expect(screen.getByText('Software Engineer, Boston, MA')).toBeTruthy();
    const facts = screen.getByRole('list', { name: 'Cluster status' });
    expect(facts.textContent).toContain('Open to work');
    expect(facts.textContent).toContain('2 Ready, 0 cordoned');
    expect(facts.textContent).toContain(`${String(SNAPSHOT.projects.length)} projects`);
    expect(screen.getByText(/Nodes are places I worked and studied/)).toBeTruthy();
  });

  it('runs the node and pod lists from the about view', async () => {
    setup();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: '2 Ready, 0 cordoned' }));
    });
    expect($terminal.get().entries.at(-1)?.input).toBe('kubectl get nodes');
    // The list replaced the about view; go back to it.
    act(() => {
      $panel.set(undefined);
    });
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: `${String(SNAPSHOT.projects.length)} projects` }));
    });
    expect($terminal.get().entries.at(-1)?.input).toBe('kubectl get pods -n projects');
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

  it('describes the selected pod with its status, tech, and outside links in a new tab', () => {
    setup();
    select('pod', 'asktrace');
    expect(screen.getByText('describe pod/asktrace')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Tech used in askTRACE' }).textContent).toBe('GoKafka');
    const source = screen.getByRole('link', { name: 'Source on GitHub' });
    expect(source.getAttribute('href')).toBe('https://github.com/trace-survey-analysis');
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('describes a control plane component with its labels and runs the list of all of them', async () => {
    setup();
    select('component', 'etcd-control-plane');
    expect(screen.getByText('describe pod/etcd-control-plane -n kube-system')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'etcd' })).toBeTruthy();
    expect(screen.getByText('Running')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Labels on etcd' }).textContent).toBe(
      'component=etcdtier=control-plane',
    );
    expect(screen.getByText(/Stores the cluster state/)).toBeTruthy();
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'All components' }));
    });
    expect($terminal.get().entries.at(-1)?.input).toBe('kubectl get pods -n kube-system');
  });

  it('describes a certificate with its status, issuer, and month', () => {
    setup();
    select('certificate', 'aws-saa');
    expect(screen.getByText('describe certificate/aws-saa')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'AWS Solutions Architect' })).toBeTruthy();
    expect(screen.getByText('Issued')).toBeTruthy();
    expect(screen.getByText('AWS, Mar 2024')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All certificates' })).toBeTruthy();
    select('certificate', 'cka');
    expect(screen.getByText('In progress')).toBeTruthy();
    expect(screen.getByText('CNCF')).toBeTruthy();
  });

  it('describes an achievement with its org, month, node, summary, and outside link', async () => {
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
    expect(screen.getByRole('heading', { name: 'Hackathon win, NEU' })).toBeTruthy();
    expect(screen.getByText('Feb 2025')).toBeTruthy();
    expect(screen.getByText('Won it.')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Details' });
    expect(link.getAttribute('href')).toBe('https://example.com/win');
    expect(link.getAttribute('target')).toBe('_blank');
    await actAsync(() => {
      fireEvent.click(screen.getByRole('link', { name: 'node/northeastern' }));
    });
    expect($terminal.get().entries.at(-1)?.input).toBe('kubectl describe node northeastern');
  });

  it('runs a pod of the selected node in place', async () => {
    setup();
    select('node', 'mastercontrol');
    const pod = screen.getByRole('link', { name: 'deployment-gating-bot' });
    await actAsync(() => {
      fireEvent.click(pod);
    });
    expect($terminal.get().entries.at(-1)?.input).toBe('kubectl describe pod deployment-gating-bot');
    expect(screen.getByText('describe pod/deployment-gating-bot')).toBeTruthy();
  });

  it('loads the contact manifest on demand', async () => {
    setup();
    await actAsync(() => {
      void runCommand('kubectl apply -f contact.yaml', 'chip');
    });
    expect(await screen.findByRole('form', { name: 'Contact manifest' })).toBeTruthy();
  });

  it('has no footer: no Copy link and no pager while the view fits', () => {
    setup();
    select('pod', 'asktrace');
    expect(screen.queryByRole('button', { name: /copy link/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });

  describe('list views (inventory §3)', () => {
    it('opens the experience list for get nodes, each entry running its node', async () => {
      setup();
      await run('kubectl get nodes');
      expect(screen.getByText('get nodes')).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Experience and education' })).toBeTruthy();
      expect(screen.getByText('Jan 2024')).toBeTruthy();
      expect(screen.getAllByText('Northeastern University')).toHaveLength(2);
      await actAsync(() => {
        fireEvent.click(screen.getByRole('link', { name: 'DevOps Engineer (Co-op)' }));
      });
      expect(lastInput()).toBe('kubectl describe node mastercontrol');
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
      expect(facts?.textContent).toBe('Category-Levelnot ratedUsed in1 projects');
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
  });

  describe('on the one-screen desktop layout', () => {
    beforeEach(() => {
      media({ desk: true });
    });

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

  describe('on phones, in the bottom sheet', () => {
    beforeEach(() => {
      media({ phone: true });
    });

    it('keeps the about view until a command runs, then shows the latest result', async () => {
      seedTerminal('kubectl cluster-info', { kind: 'lines', about: true, lines: [{ text: 'seeded' }] });
      setup();
      expect(screen.getByRole('heading', { name: 'Sohan Patil' })).toBeTruthy();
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

    it('shows a describe result as the usual details', async () => {
      setup();
      await actAsync(() => {
        void runCommand('kubectl describe pod asktrace', 'chip');
      });
      expect(screen.getByRole('heading', { name: 'askTRACE' })).toBeTruthy();
    });

    it('shows the contact manifest in the sheet, not the terminal echo', async () => {
      setup();
      await actAsync(() => {
        void runCommand('kubectl apply -f contact.yaml', 'chip');
      });
      expect(await screen.findByRole('form', { name: 'Contact manifest' })).toBeTruthy();
      expect(screen.queryByText(/is open in the details panel/)).toBeNull();
    });
  });
});
