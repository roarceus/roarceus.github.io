// @vitest-environment happy-dom
import { act, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePager } from './usePager';

/** happy-dom does no layout: the box is 100px tall and the content as tall as `contentHeight`. */
let contentHeight = 0;

function Paged({ view, keyed = false }: { view: string; keyed?: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pager = usePager(boxRef, contentRef, true, view);
  return (
    <div>
      <div
        ref={(el) => {
          boxRef.current = el;
          if (!el) return;
          Object.defineProperty(el, 'clientHeight', { configurable: true, value: 100 });
          Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => contentHeight });
        }}
      >
        <div key={keyed ? view : undefined} ref={contentRef}>
          <h2>{view}</h2>
        </div>
      </div>
      <p data-testid="count">{`${String(pager.page + 1)} / ${String(pager.pages)}`}</p>
    </div>
  );
}

const actEnv = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined };

afterEach(() => {
  actEnv.IS_REACT_ACT_ENVIRONMENT = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('usePager on a new view', () => {
  // #196: a view opened from the terminal (a store update, not a click) painted with the last view's
  // count and scroll position until the pager measured after paint, so "3 / 3" sat under a new view.
  it('shows the new view page count in the same commit as its content', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    actEnv.IS_REACT_ACT_ENVIRONMENT = true;
    contentHeight = 300;
    await act(async () => {
      root.render(<Paged view="node" />);
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="count"]')?.textContent).toBe('1 / 3');

    // Outside act, as in the browser: React commits the new view in one task and runs passive
    // effects in a later one. A MutationObserver reads the count right after the commit.
    actEnv.IS_REACT_ACT_ENVIRONMENT = false;
    contentHeight = 90;
    const atCommit = new Promise<string | null | undefined>((resolve) => {
      const observer = new MutationObserver(() => {
        if (container.querySelector('h2')?.textContent !== 'pod') return;
        observer.disconnect();
        resolve(container.querySelector('[data-testid="count"]')?.textContent);
      });
      observer.observe(container, { subtree: true, childList: true, characterData: true });
    });
    root.render(<Paged view="pod" />);
    expect(await atCommit).toBe('1 / 1');
    root.unmount();
  });

  // #208: the panel keys its content per view so the new view fades in. The pager must then watch the
  // new content box, or content that grows after it renders (streamed lines, fonts) never re-pages.
  it('watches the new content box when the content remounts for a new view', async () => {
    const observed = new Set<Element>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(el: Element) {
          observed.add(el);
        }
        disconnect() {
          observed.clear();
        }
      },
    );
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    actEnv.IS_REACT_ACT_ENVIRONMENT = true;
    contentHeight = 90;
    await act(async () => {
      root.render(<Paged view="node" keyed />);
      await Promise.resolve();
    });
    await act(async () => {
      root.render(<Paged view="pod" keyed />);
      await Promise.resolve();
    });
    const content = container.querySelector('h2')?.parentElement;
    expect(content && observed.has(content)).toBe(true);
    root.unmount();
  });
});
