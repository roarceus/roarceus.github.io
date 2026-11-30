import { afterEach, describe, expect, it, vi } from 'vitest';

import { $terminal, announce } from './terminal';

describe('announce', () => {
  afterEach(() => {
    vi.useRealTimers();
    $terminal.setKey('announcement', '');
  });

  it('puts the text in the live region', () => {
    announce('3D view restored.');
    expect($terminal.get().announcement).toBe('3D view restored.');
  });

  it('says the same text again by clearing the region first', () => {
    vi.useFakeTimers();
    announce('Showing the 2D map.');
    announce('Showing the 2D map.');
    expect($terminal.get().announcement).toBe('');
    vi.runAllTimers();
    expect($terminal.get().announcement).toBe('Showing the 2D map.');
  });
});
