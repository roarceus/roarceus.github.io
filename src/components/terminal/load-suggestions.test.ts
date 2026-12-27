import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
});

describe('loadSuggestions (#361)', () => {
  it('loads once', async () => {
    const part = { Suggestions: () => null };
    vi.doMock('./Suggestions', () => part);
    const { $suggestions, isLoading, loadSuggestions } = await import('./load-suggestions');
    const loading = loadSuggestions();
    expect(isLoading()).toBe(true);
    expect(loadSuggestions()).toBe(loading);
    await loading;
    expect(isLoading()).toBe(false);
    expect($suggestions.get()?.Suggestions).toBe(part.Suggestions);
  });

  it('says it is not loading once it failed, so Tab is free, and tries again when asked', async () => {
    let fails = true;
    vi.doMock('./Suggestions', () => {
      if (fails) throw new Error('offline');
      return { Suggestions: () => null };
    });
    const { $suggestions, isLoading, loadSuggestions } = await import('./load-suggestions');
    await loadSuggestions();
    expect(isLoading()).toBe(false);
    expect($suggestions.get()).toBeUndefined();
    fails = false;
    await loadSuggestions();
    expect($suggestions.get()).toBeDefined();
  });
});
