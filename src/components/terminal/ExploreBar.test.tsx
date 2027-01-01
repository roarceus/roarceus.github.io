// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commandChips } from '@/config/chips';
import { SNAPSHOT } from '@/lib/commands/fixtures';
import type { PodPhase } from '@/lib/content/cluster';
import { $controlsHidden, $exploreOpen, closeExplore, openExplore } from '@/lib/state/controls';
import { play, resetGame } from '@/lib/state/game';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $sceneMode, $steering } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminalOpen } from '@/lib/state/terminal';

import { ExploreBar } from './ExploreBar';
import { actAsync } from './test-utils';

const SECTIONS = [
  'About',
  'Experience',
  'Projects',
  'Skills',
  'Certifications',
  'Achievements',
  'Updates',
] as const;

beforeEach(() => {
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $terminalOpen.set(false);
  $panelOpen.set(false);
  $panel.set(undefined);
  $steering.set(false);
  $sceneMode.set({ mode: '2d' });
  $controlsHidden.set(false);
  closeExplore();
});
afterEach(() => {
  cleanup();
  resetGame();
});

const show = () => render(<ExploreBar base="/" chips={commandChips()} />);
const explore = () => screen.getByRole('button', { name: 'Explore' });
const names = () => screen.getAllByRole('link').map((link) => link.textContent);
const crash = (...slugs: string[]) =>
  actAsync(() => {
    void play(slugs.map((slug) => ({ kind: 'phase', slug, phase: 'CrashLoopBackOff' })));
  });

describe('ExploreBar (#359)', () => {
  it('starts with Explore closed and no section in sight', () => {
    show();
    expect(explore().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('opens the sections in its place, with the focus on the first', async () => {
    show();
    await actAsync(() => {
      fireEvent.click(explore());
    });
    expect(explore().getAttribute('aria-expanded')).toBe('true');
    // The two at the end are for phones, which have no terminal to put them in.
    expect(names()).toEqual([...SECTIONS, 'Step inside a pod', 'Break something']);
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'About' }));
    for (const name of ['Step inside a pod', 'Break something'])
      expect(screen.getByRole('link', { name }).closest('li')?.className).toContain('desk:hidden');
  });

  it('marks the section whose view shows, and starts there', async () => {
    $panel.set({ target: { kind: 'achievements' }, id: 1 });
    $panelOpen.set(true);
    show();
    await actAsync(openExplore);
    const marked = screen.getByRole('link', { name: 'Achievements' });
    expect(marked.getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(marked);
    await actAsync(() => {
      $panelOpen.set(false);
    });
    expect(marked.getAttribute('aria-current')).toBeNull();
  });

  it('keeps the marked section in sight, since a phone swipes the line', async () => {
    show();
    await actAsync(openExplore);
    const seen = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    await actAsync(() => {
      $panel.set({ target: { kind: 'updates' }, id: 2 });
      $panelOpen.set(true);
    });
    expect(seen.mock.contexts).toEqual([screen.getByRole('link', { name: 'Updates' })]);
    seen.mockRestore();
  });

  it('gives the focus back to Explore when the sections close', async () => {
    show();
    await actAsync(openExplore);
    await actAsync(closeExplore);
    expect(document.activeElement).toBe(explore());
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('leaves the focus where the visitor put it', async () => {
    show();
    const elsewhere = document.body.appendChild(document.createElement('button'));
    await actAsync(openExplore);
    elsewhere.focus();
    await actAsync(closeExplore);
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('has Self-heal while a pod fails, and Break something while one is left', async () => {
    show();
    await crash('asktrace');
    expect(names()).toEqual(['Self-heal', 'Break something']);
    await crash('deployment-gating-bot');
    expect(names()).toEqual(['Self-heal']);
  });

  it('moves the focus on when a button goes', async () => {
    show();
    await crash('asktrace');
    screen.getByRole('link', { name: 'Self-heal' }).focus();
    await actAsync(() => {
      void play([{ kind: 'phase', slug: 'asktrace', phase: 'Terminating' as PodPhase }]);
    });
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.activeElement).toBe(explore());
  });

  describe('when the harbor comes in (#420)', () => {
    const waits = () =>
      document.querySelector('[data-slot="helm"]')?.classList.contains('desk:hidden') ?? false;
    const scene = (mode: '2d' | '3d') =>
      actAsync(() => {
        $sceneMode.set({ mode });
      });

    it('shows the helm at once while every pod is healthy', async () => {
      show();
      await scene('3d');
      expect(waits()).toBe(false);
    });

    it('keeps the helm out of the row while a pod fails, so Self-heal stays where it is', async () => {
      show();
      await crash('asktrace');
      await scene('3d');
      expect(waits()).toBe(true);
      await actAsync(resetGame);
      expect(waits()).toBe(false);
    });

    it('leaves the helm where it was when a pod fails later', async () => {
      show();
      await scene('3d');
      await crash('asktrace');
      expect(waits()).toBe(false);
    });

    it('never hides the way to leave the helm', async () => {
      show();
      await crash('asktrace');
      await scene('3d');
      await actAsync(() => {
        $steering.set(true);
      });
      expect(waits()).toBe(false);
      await actAsync(() => {
        $steering.set(false);
      });
      expect(waits()).toBe(false);
    });
  });

  it("keeps the scene's slot in the page, and shows it alone at the helm", async () => {
    const { container } = show();
    const slot = container.querySelector('[data-slot="helm"]');
    expect(slot?.childElementCount).toBe(0);
    await actAsync(openExplore);
    expect(slot?.closest('[hidden]')).not.toBeNull();
    await actAsync(() => {
      $steering.set(true);
    });
    expect($exploreOpen.get()).toBe(false);
    expect(container.querySelector('[data-slot="helm"]')).toBe(slot);
    expect(slot?.closest('[hidden]')).toBeNull();
    expect(within(container).queryByRole('button', { name: 'Explore' })).toBeNull();
  });
});
