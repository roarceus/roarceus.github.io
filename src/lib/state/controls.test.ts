import { beforeEach, describe, expect, it } from 'vitest';

import { SNAPSHOT } from '@/lib/commands/fixtures';

import { $booth, visitBooth } from './booth';
import { bottleNote } from './bottle';
import { $controlsHidden, $exploreOpen, closeExplore, openExplore } from './controls';
import { play, resetGame } from './game';
import { $steering } from './scene';
import { $snapshot } from './snapshot-loader';
import { $terminalOpen } from './terminal';

const crash = (slug: string) => play([{ kind: 'phase', slug, phase: 'CrashLoopBackOff' }]);

beforeEach(() => {
  resetGame();
  $snapshot.set({ status: 'ready', data: SNAPSHOT });
  $steering.set(false);
  $booth.set(undefined);
  $controlsHidden.set(false);
  $terminalOpen.set(false);
  closeExplore();
});

describe('one thing open at a time (#359)', () => {
  it('folds the terminal when the sections open', () => {
    $terminalOpen.set(true);
    openExplore();
    expect($exploreOpen.get()).toBe(true);
    expect($terminalOpen.get()).toBe(false);
  });

  it('folds the sections when the terminal opens', () => {
    openExplore();
    $terminalOpen.set(true);
    expect($exploreOpen.get()).toBe(false);
  });

  it('folds the sections for the first pod that fails, and not for the next', async () => {
    openExplore();
    await crash('asktrace');
    expect($exploreOpen.get()).toBe(false);
    openExplore();
    await crash('deployment-gating-bot');
    expect($exploreOpen.get()).toBe(true);
  });

  it('folds both when the visitor takes the helm', () => {
    openExplore();
    $steering.set(true);
    expect($exploreOpen.get()).toBe(false);
    $steering.set(false);
    $terminalOpen.set(true);
    $steering.set(true);
    expect($terminalOpen.get()).toBe(false);
  });
});

describe('hiding the buttons (#359)', () => {
  it('folds the terminal, and opens it again with the buttons', () => {
    $terminalOpen.set(true);
    $controlsHidden.set(true);
    expect($terminalOpen.get()).toBe(false);
    $controlsHidden.set(false);
    expect($terminalOpen.get()).toBe(true);
  });

  it('leaves a folded terminal folded', () => {
    $controlsHidden.set(true);
    $controlsHidden.set(false);
    expect($terminalOpen.get()).toBe(false);
  });

  it('keeps the sections as they were', () => {
    openExplore();
    $controlsHidden.set(true);
    $controlsHidden.set(false);
    expect($exploreOpen.get()).toBe(true);
  });

  it('brings the buttons back for whatever opens the terminal, so no answer is lost', () => {
    $terminalOpen.set(true);
    $controlsHidden.set(true);
    $terminalOpen.set(true);
    expect($controlsHidden.get()).toBe(false);
    expect($terminalOpen.get()).toBe(true);
  });

  it("doesn't open the terminal over the helm or the bottle's message, which began meanwhile", () => {
    for (const begin of [
      () => {
        $steering.set(true);
      },
      bottleNote(() => undefined).open,
    ]) {
      $steering.set(false);
      $terminalOpen.set(true);
      $controlsHidden.set(true);
      begin();
      $controlsHidden.set(false);
      expect($terminalOpen.get()).toBe(false);
    }
  });

  it("doesn't open the terminal over a visit to the booth that began meanwhile", () => {
    $terminalOpen.set(true);
    $controlsHidden.set(true);
    $booth.set('hello');
    visitBooth();
    $controlsHidden.set(false);
    expect($terminalOpen.get()).toBe(false);
    expect($booth.get()).toBe('hello');
  });
});
