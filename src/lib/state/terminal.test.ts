import { afterEach, describe, expect, it, vi } from 'vitest';

import { $terminal, announce, nextPage, pageRows, summarize, type Entry } from './terminal';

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

describe('pageRows', () => {
  it('leaves the last line of the box for the more line, as the concept does', () => {
    // 120px of 20px lines: five result lines and `-- more (i/n) --`.
    expect(pageRows(120, 20)).toBe(5);
    expect(pageRows(139, 20)).toBe(5);
    expect(pageRows(140, 20)).toBe(6);
  });

  it('never shows fewer than three lines a page', () => {
    expect(pageRows(60, 20)).toBe(3);
    expect(pageRows(0, 20)).toBe(3);
  });

  it('treats a line height of zero or less as 20px', () => {
    expect(pageRows(120, 0)).toBe(5);
    expect(pageRows(120, Number.NaN)).toBe(5);
  });
});

describe('nextPage', () => {
  it('steps to the next page and wraps to the first after the last', () => {
    expect(nextPage(0, 3)).toBe(1);
    expect(nextPage(2, 3)).toBe(0);
  });

  it('stays on page one when there is one page or none', () => {
    expect(nextPage(0, 1)).toBe(0);
    expect(nextPage(0, 0)).toBe(0);
  });
});

describe('summarize', () => {
  it('adds the lines printed under the output (stage-6 design §6.1)', () => {
    const entry = (after?: { text: string }[]): Entry => ({
      id: 1,
      input: 'kubectl version',
      source: 'input',
      result: { kind: 'lines', lines: [{ text: 'Client Version: v0.4.0' }], ...(after && { after }) },
    });
    expect(summarize(entry())).toBe('Client Version: v0.4.0');
    expect(summarize(entry([{ text: 'badge unlocked: first command' }]))).toBe(
      'Client Version: v0.4.0. badge unlocked: first command',
    );
  });
});
