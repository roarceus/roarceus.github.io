// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { $exploreOpen, closeExplore, openExplore } from '@/lib/state/controls';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { $terminal } from '@/lib/state/terminal';
import { DESK_QUERY } from '@/lib/utils/screen';

import { startSceneKeys } from './scene-keys';

let stop: () => void;
let desk = true;

beforeEach(() => {
  desk = true;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: desk && query === DESK_QUERY }));
  $panelOpen.set(true);
  closeExplore();
  const input = document.createElement('input');
  input.id = 'cmd';
  const form = document.createElement('form');
  const message = document.createElement('textarea');
  message.id = 'message';
  form.append(message);
  document.body.replaceChildren(input, form);
  $sceneFilter.set(undefined);
  $panel.set({ target: { kind: 'pod', name: 'asktrace' }, id: 1 });
  $selection.set({ kind: 'pod', name: 'asktrace' });
  stop = startSceneKeys();
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

const press = (selector = 'body', init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  document.querySelector(selector)?.dispatchEvent(event);
};

describe('startSceneKeys', () => {
  it('goes home on Esc, from the prompt too', () => {
    press('#cmd');
    expect($selection.get()).toBeUndefined();
  });

  it('clears only the filter when there is one, so the panel keeps its view', () => {
    $sceneFilter.set({ skill: 'go' });
    press();
    expect($sceneFilter.get()).toBeUndefined();
    expect($selection.get()).toBeDefined();
    expect($panelOpen.get()).toBe(true);
  });

  it('folds the sections before it goes home (#359)', () => {
    openExplore();
    press();
    expect($exploreOpen.get()).toBe(false);
    expect($selection.get()).toBeDefined();
    press();
    expect($selection.get()).toBeUndefined();
  });

  it('on phones, closes the details window before the sections (#359)', () => {
    desk = false;
    openExplore();
    press();
    expect($panelOpen.get()).toBe(false);
    expect($exploreOpen.get()).toBe(true);
    press();
    expect($exploreOpen.get()).toBe(false);
  });

  it('on phones, closes the details window first, then clears the filter', () => {
    desk = false;
    $sceneFilter.set({ skill: 'go' });
    press();
    expect($panelOpen.get()).toBe(false);
    expect($selection.get()).toBeDefined();
    expect($sceneFilter.get()).toEqual({ skill: 'go' });
    press();
    expect($sceneFilter.get()).toBeUndefined();
  });

  it('clears the filter with its button, for screens without an Esc key', () => {
    const button = document.createElement('button');
    button.dataset.clearFilter = '';
    const heading = document.createElement('h1');
    heading.id = 'cluster-heading';
    heading.tabIndex = -1;
    document.body.append(button, heading);
    $sceneFilter.set({ skill: 'go' });
    button.click();
    expect($sceneFilter.get()).toBeUndefined();
    // The button hides itself, so focus moves on.
    expect(document.activeElement).toBe(heading);
    expect($panel.get()).toBeDefined();
  });

  it('leaves the pod with its button on phones (#107), then focuses the heading', async () => {
    const button = document.createElement('button');
    button.dataset.leavePod = '';
    const heading = document.createElement('h1');
    heading.id = 'cluster-heading';
    heading.tabIndex = -1;
    document.body.append(button, heading);
    $terminal.set({ entries: [], history: [], announcement: '' });
    button.click();
    expect(document.activeElement).toBe(heading);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect($terminal.get().entries.at(-1)?.input).toBe('exit');
  });

  it('leaves Esc alone in a form, so a drafted message survives', () => {
    press('#message');
    expect($panel.get()).toBeDefined();
  });

  it('ignores other keys, shortcuts, composing text, and an Esc something else used', () => {
    press('body', { key: 'a' });
    press('body', { ctrlKey: true });
    press('body', { isComposing: true });
    document.querySelector('#cmd')?.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    press('#cmd');
    expect($panel.get()).toBeDefined();
  });

  it('stops when stopped', () => {
    stop();
    press();
    expect($panel.get()).toBeDefined();
  });
});

describe('Esc after a click (#381)', () => {
  const button = () => {
    const it = document.createElement('button');
    document.body.append(it);
    it.focus();
    return it;
  };
  const point = () => document.dispatchEvent(new Event('pointerdown'));

  it('lets go of what a mouse or a finger pressed, each time', () => {
    const it = button();
    point();
    press('button');
    expect(document.activeElement).toBe(document.body);
    it.focus();
    press('button');
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves the focus with the keyboard, after a click too', () => {
    const it = button();
    press('button');
    expect(document.activeElement).toBe(it);
    point();
    press('button', { key: 'Tab' });
    press('button');
    expect(document.activeElement).toBe(it);
  });

  it('goes from the details to my name, which draws no ring', () => {
    const it = button();
    const card = document.createElement('section');
    card.dataset.details = '';
    const name = Object.assign(document.createElement('h1'), { id: 'cluster-heading', tabIndex: -1 });
    document.body.append(card, name);
    card.append(it);
    it.focus();
    point();
    press('button');
    expect(document.activeElement).toBe(name);
  });

  it('leaves it in a field', () => {
    const input = document.querySelector<HTMLInputElement>('#cmd');
    input?.focus();
    point();
    press('#cmd');
    expect(document.activeElement).toBe(input);
  });
});
