// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { startHeaderSize } from './header-size';

// The header's height as `--header` on the body (#305): the phone's contact window covers the header by it, and
// the desk's object list starts under it.
let resize: () => void = () => undefined;

class FakeObserver {
  constructor(callback: () => void) {
    resize = callback;
  }
  observe = vi.fn();
  disconnect = vi.fn();
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  document.body.style.removeProperty('--header');
});

describe('startHeaderSize', () => {
  it('sets --header to the header height and follows it', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    const header = document.createElement('header');
    header.dataset.sceneHeader = '';
    document.body.append(header);
    let height = 151.3;
    header.getBoundingClientRect = () => ({ height }) as DOMRect;
    const stop = startHeaderSize(document);
    expect(document.body.style.getPropertyValue('--header')).toBe('151.3px');
    height = 108.6;
    resize();
    expect(document.body.style.getPropertyValue('--header')).toBe('108.6px');
    stop();
  });

  it('does nothing without a header', () => {
    vi.stubGlobal('ResizeObserver', FakeObserver);
    startHeaderSize(document)();
    expect(document.body.style.getPropertyValue('--header')).toBe('');
  });
});
