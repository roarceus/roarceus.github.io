import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import { nextPage } from '@/lib/state/terminal';

/** A block's top and bottom, in pixels from the top of the content. */
interface Block {
  top: number;
  bottom: number;
}

/**
 * Where each page starts, in pixels from the top of the content. A page ends before the first block
 * that doesn't fit whole, so nothing is cut in half; a block taller than the box is stepped through
 * in whole lines instead (the terminal's one long result). Pure, so it's unit-tested.
 */
export function pageBreaks(blocks: Block[], height: number, scrollHeight: number, line: number): number[] {
  const step = Math.max(line, Math.floor(height / line) * line);
  const starts = [0];
  for (let start = 0; start + height < scrollHeight;) {
    const end = start + height;
    // The block across the bottom edge starts the next page; with none across it, the first block
    // below the edge does (one in the gap under the box). One that started on this page or earlier
    // is taller than the box: step through it.
    const across = blocks.find(({ top, bottom }) => top < end && bottom > end);
    const below = across ? undefined : blocks.find(({ top }) => top >= end);
    // Less than a line with no block in it: a button's hit area, which reaches past its edge.
    if (!across && !below && scrollHeight - end < line) break;
    const cut = across ?? below;
    const next = cut && cut.top > start ? cut.top : start + step;
    starts.push(next);
    start = next;
  }
  return starts;
}

function pageStarts(box: HTMLElement, content: HTMLElement | null, line: number): number[] {
  const blocks = content
    ? [...content.children]
        // The contact form pages between its fields, so none is cut in half.
        .flatMap((child) => (child instanceof HTMLFormElement ? [...child.children] : [child]))
        .map((child) => {
          const el = child as HTMLElement;
          const top = el.offsetTop - content.offsetTop;
          return { top, bottom: top + el.offsetHeight };
        })
    : [];
  return pageBreaks(blocks, box.clientHeight, box.scrollHeight, line);
}

const isEditable = (target: EventTarget): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * Pages a box that must never scroll (ADR 0005, ADR 0008). The box
 * clips its content (overflow hidden) and the pager moves `scrollTop` a page at a time, like `less`.
 * A part of the next page that shows below a page break is clipped, so each page shows whole blocks
 * or whole lines. `resetKey` changing (a new result or item) goes back to page 1; content that grows
 * (streamed lines) adds pages. `first` is the page a view opens on, when not its first.
 */
export function usePager(
  box: RefObject<HTMLElement | null>,
  content: RefObject<HTMLElement | null>,
  active: boolean,
  resetKey: unknown,
  first = 0,
) {
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const starts = useRef([0]);
  const current = useRef(0);
  /** The control whose page shows, until the reader turns the page. */
  const followed = useRef<HTMLElement | undefined>(undefined);

  /** The page a control in the content is on. */
  const pageOf = useCallback(
    (control: HTMLElement) => {
      const el = content.current;
      if (!el?.contains(control)) return -1;
      const top = control.getBoundingClientRect().top - el.getBoundingClientRect().top;
      // Page starts are whole pixels, and a control can sit a fraction above its own (Firefox, #266).
      return starts.current.findLastIndex((start) => start <= top + 1);
    },
    [content],
  );

  const show = useCallback(
    (index: number) => {
      const el = box.current;
      if (!el) return;
      const top = starts.current[index] ?? 0;
      const end = starts.current[index + 1];
      el.scrollTop = top;
      const hidden = end === undefined ? 0 : el.clientHeight - (end - top);
      el.style.clipPath = hidden > 0 ? `inset(0 0 ${String(hidden)}px 0)` : '';
    },
    [box],
  );

  const measure = useCallback(() => {
    const el = box.current;
    if (!active || !el) {
      starts.current = [0];
      current.current = 0;
      if (el) el.style.clipPath = '';
      setPages(1);
      setPage(0);
      return;
    }
    const line = Number.parseFloat(getComputedStyle(el).lineHeight) || 20;
    starts.current = pageStarts(el, content.current, line);
    setPages(starts.current.length);
    // Layout settles after the first measure (fonts, streamed lines, a resized window): keep the page
    // the reader is on, with its scroll position and clip recomputed for the new layout. A control can
    // take focus before the first measure, or move to another page: its page shows.
    const focused = followed.current;
    const index = focused && focused === document.activeElement ? pageOf(focused) : -1;
    current.current = index >= 0 ? index : Math.min(current.current, starts.current.length - 1);
    setPage(current.current);
    show(current.current);
  }, [box, content, active, show, pageOf]);

  // Before paint (#196): a new view must never show with the last view's count and scroll position.
  useLayoutEffect(() => {
    // Only a paged box is moved; below the one-screen layout the box scrolls and follows on its own.
    current.current = first;
    followed.current = undefined;
    measure();
  }, [measure, resetKey, first]);

  // `resetKey` too: content keyed per view (the panel's fade, #208) is a new element, so watch that one.
  useEffect(() => {
    const el = content.current;
    if (!active || !el || !box.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(box.current);
    return () => {
      observer.disconnect();
    };
  }, [box, content, active, measure, resetKey]);

  const go = (next: number) => {
    followed.current = undefined;
    const target = Math.max(0, Math.min(starts.current.length - 1, next));
    current.current = target;
    setPage(target);
    show(target);
  };

  /**
   * Space and Page Down for the next page, Page Up for the previous one, while the box has focus. Keys
   * typed into a field (the contact form) stay with the field.
   */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!active || pages < 2 || isEditable(event.target)) return;
    if (event.key === ' ' || event.key === 'PageDown') {
      event.preventDefault();
      go(page + 1);
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      go(page - 1);
    }
  };

  /** Focus that lands on a field on another page (Tab, an error focusing a field) turns to that page. */
  const onFocus = (event: FocusEvent<HTMLElement>) => {
    // Only what pages: the pager buttons and the panel itself sit outside the content.
    if (!active || !(event.target instanceof HTMLElement)) return;
    const index = pageOf(event.target);
    if (index < 0) return;
    if (index !== current.current) go(index);
    followed.current = event.target;
  };

  return {
    page,
    pages,
    next: () => {
      go(page + 1);
    },
    previous: () => {
      go(page - 1);
    },
    /** The next page, wrapping to the first after the last (the terminal's Space, as the concept). */
    // From the ref, not the render's `page`: two presses before a re-render still move two pages.
    advance: () => {
      go(nextPage(current.current, starts.current.length));
    },
    onKeyDown,
    onFocus,
  };
}
