// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { $panel } from '@/lib/state/panel';
import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

import { startSceneKeys } from './scene-keys';

let stop: () => void;

beforeEach(() => {
  const input = document.createElement('input');
  input.id = 'cmd';
  const form = document.createElement('form');
  const message = document.createElement('textarea');
  message.id = 'message';
  form.append(message);
  document.body.replaceChildren(input, form);
  history.replaceState(null, '', '/?run=kubectl+describe+pod+asktrace&x=1');
  $sceneFilter.set(undefined);
  $panel.set({ target: { kind: 'pod', name: 'asktrace' }, id: 1 });
  $selection.set({ kind: 'pod', name: 'asktrace' });
  stop = startSceneKeys();
});

afterEach(() => {
  stop();
});

const press = (selector = 'body', init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  document.querySelector(selector)?.dispatchEvent(event);
};

describe('startSceneKeys', () => {
  it('goes home on Esc, from the prompt too, and drops run from the URL', () => {
    press('#cmd');
    expect($selection.get()).toBeUndefined();
    expect(window.location.search).toBe('?x=1');
  });

  it('clears only the filter when there is one, so the URL keeps its view', () => {
    $sceneFilter.set({ skill: 'go' });
    press();
    expect($sceneFilter.get()).toBeUndefined();
    expect($selection.get()).toBeDefined();
    expect(window.location.search).toContain('run=');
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
