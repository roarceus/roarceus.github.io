import { describe, expect, it } from 'vitest';

import { $panel, $panelOpen, closePanel, keepsCamera } from './panel';
import { $sceneFilter } from './scene';
import { $selection } from './selection';

describe('closePanel', () => {
  it('closes the window with nothing selected, and keeps the skill filter so its pods stay lit', () => {
    $panelOpen.set(true);
    $panel.set({ target: { kind: 'skill', name: 'go' }, id: 1 });
    $selection.set({ kind: 'pod', name: 'asktrace' });
    $sceneFilter.set({ skill: 'go' });
    closePanel();
    expect($panelOpen.get()).toBe(false);
    expect($panel.get()).toBeUndefined();
    expect($selection.get()).toBeUndefined();
    expect($sceneFilter.get()).toEqual({ skill: 'go' });
    $sceneFilter.set(undefined);
  });
});

describe('keepsCamera', () => {
  it('keeps the camera only for the skills list (top skills)', () => {
    expect(keepsCamera({ kind: 'skills' })).toBe(true);
    expect(keepsCamera({ kind: 'experience' })).toBe(false);
    expect(keepsCamera({ kind: 'node', name: 'mastercontrol' })).toBe(false);
    expect(keepsCamera(undefined)).toBe(false);
  });
});
