import { useStore } from '@nanostores/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { startDeepLinks } from '@/components/cluster/deep-link';
import { startMapSync } from '@/components/cluster/map-sync';
import { startPageRunLinks } from '@/components/cluster/page-run-links';
import { startSceneKeys } from '@/components/cluster/scene-keys';
import { startScene3d, startScene3dWithHook } from '@/components/cluster/scene3d/load';
import { button, commandChip, focusRing } from '@/components/ui/recipes';
import { useDesk, useHydrated } from '@/components/ui/useDesk';
import { usePager } from '@/components/ui/usePager';
import type { CommandChip } from '@/config/chips';
import { isEnabled } from '@/config/features';
import type { CommandContext, CommandResult } from '@/lib/commands/types';
import { echoOf } from '@/lib/parser/parse';
import { seedTerminal, setRunContext } from '@/lib/state/run';
import { $snapshot, loadSnapshot } from '@/lib/state/snapshot-loader';
import { $terminal, pageRows } from '@/lib/state/terminal';

import { LiveRegion } from './LiveRegion';
import { ResultView } from './ResultView';
import { RunLink } from './RunLink';
import { TerminalInput } from './TerminalInput';

/**
 * The docked terminal island (design doc stage-3 §5.4). The server renders today's
 * `kubectl get experience` and the chips as plain-view links, so no-JS and first paint match Stage 2;
 * hydration adds the input and turns chips and names into commands. Every run goes through
 * `runCommand`.
 */

interface Props {
  /** `url('cluster.<hash>.json')`. */
  snapshotHref: string;
  build: CommandContext['build'];
  base: string;
  /** The server-rendered first entry. */
  initial: { input: string; result: CommandResult };
  chips: CommandChip[];
}

/**
 * Where Space belongs to the focused control (it presses a button, follows a link, types, or toggles),
 * so it never pages the output there. The concept pages on Space anywhere outside the input; we keep
 * Space for controls (WCAG 2.1.1).
 */
const SPACE_KEEPERS = [
  'a[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="combobox"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="treeitem"]',
  '[role="option"]',
].join(', ');

const isAtBottom = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight <= 8;

/** Opens `port-forward` targets and follows `config use-context plain`, once per entry. */
function useActions() {
  const { entries } = useStore($terminal, { keys: ['entries'] });
  const handledRef = useRef(entries.at(-1)?.id);
  const last = entries.at(-1);
  useEffect(() => {
    if (!last || last.id === handledRef.current) return;
    handledRef.current = last.id;
    const { result } = last;
    if (result.kind !== 'action' || result.href === undefined) return;
    if (result.action === 'open') window.open(result.href, '_blank', 'noopener,noreferrer');
    if (result.action === 'navigate') window.location.assign(result.href);
  }, [last]);
  return entries;
}

export function Terminal({ snapshotHref, build, base, initial, chips }: Props) {
  // Once, before the first read of the store, so the hydrated output matches the server's. Not on
  // later renders: after Ctrl+L the output must stay empty.
  // eslint-disable-next-line @eslint-react/use-state -- a one-time initializer, not state
  useState(() => {
    setRunContext({ build, base });
    seedTerminal(initial.input, initial.result);
  });
  const entries = useActions();
  const { status } = useStore($snapshot, { keys: ['status'] });
  const hydrated = useHydrated();
  const lastId = entries.at(-1)?.id;
  // Below the one-screen layout the output scrolls. Follow it only while the reader is at the bottom;
  // scrolled up, new output waits behind "Jump to latest". `seenId` is the newest entry they were at
  // the bottom for.
  const [atBottom, setAtBottom] = useState(true);
  const [seenId, setSeenId] = useState(lastId);
  const atBottomRef = useRef(true);
  // Where the box was when last at the bottom, to notice a scroll up before its event arrives.
  const bottomTopRef = useRef(0);
  const outputId = useId();
  const frameRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // On the one-screen layout nothing scrolls (ADR 0005): the output shows only the latest result and
  // pages it like `less`, as the concept does. Earlier commands come back with Up/Down in the input.
  const desk = useDesk();
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const last = entries.at(-1);
  const pager = usePager(outputRef, contentRef, desk, lastId);
  const pagerRef = useRef(pager);
  pagerRef.current = pager;

  useEffect(() => {
    if ($snapshot.get().status === 'idle') void loadSnapshot(snapshotHref);
  }, [snapshotHref]);

  // ?run= deep links (design doc stage-3 §5.6). Here, after setRunContext, so runs use the page's base.
  useEffect(() => startDeepLinks(), []);
  // The top bar's Contact button runs `apply -f contact.yaml` in place (ADR 0005).
  useEffect(() => startPageRunLinks(), []);
  useEffect(() => startSceneKeys(), []);
  useEffect(() => {
    const stops = [...document.querySelectorAll('[data-cluster-map]')].map(startMapSync);
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  // The lazy 3D scene (stage-4 Tasks 6 and 7b): it loads only where it can run, and comes and goes as
  // the window crosses 900px wide. Everyone else keeps the map.
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('[data-renderer]');
    if (!stage || !isEnabled('cluster3d')) return undefined;
    return isEnabled('fixtures') ? startScene3dWithHook(stage) : startScene3d(stage);
  }, []);

  // The concept's page size (inventory §8): the output box less one line for `-- more --`, never under
  // three lines. CSS draws the same (desk:h-25 in the desk:h-30 box) for the server render; this keeps
  // it right when the box or the line height differ (a larger default text size).
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const log = outputRef.current;
    if (!frame || !log) return;
    if (!desk) {
      log.style.height = '';
      return;
    }
    const line = Number.parseFloat(getComputedStyle(log).lineHeight) || 20;
    log.style.height = `${String(pageRows(frame.clientHeight, line) * line)}px`;
  }, [desk]);

  // Space pages the output from anywhere but a control, as the concept does (inventory §2).
  useEffect(() => {
    if (!desk) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if (pagerRef.current.pages < 2) return;
      if (event.target instanceof Element && event.target.closest(SPACE_KEEPERS)) return;
      event.preventDefault();
      pagerRef.current.advance();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [desk]);

  const toBottom = () => {
    const box = outputRef.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    bottomTopRef.current = box.scrollTop;
  };

  // Follows new output while the reader is at the bottom. Browsers send the scroll event a frame late, so
  // a box that moved up since is a reader scrolling up, unless it's at its end (the output shrank).
  const follow = () => {
    const box = outputRef.current;
    if (!box || !atBottomRef.current) return;
    if (box.scrollTop < bottomTopRef.current - 8 && !isAtBottom(box)) return;
    toBottom();
  };

  useEffect(() => {
    // The one-screen layout pages the same box, so its positions mean nothing here.
    if (desk) bottomTopRef.current = 0;
    else follow();
  }, [lastId, desk]);

  // Streamed lines grow the output after the entry lands: keep following while at the bottom.
  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!deskRef.current) follow();
    });
    observer.observe(content);
    return () => {
      observer.disconnect();
    };
  }, []);

  const onScroll = () => {
    const box = outputRef.current;
    if (!box) return;
    const bottom = isAtBottom(box);
    atBottomRef.current = bottom;
    if (bottom) bottomTopRef.current = box.scrollTop;
    setAtBottom(bottom);
    if (bottom) setSeenId(lastId);
  };

  const showJump = !desk && !atBottom && lastId !== seenId;

  return (
    <section
      aria-label="Terminal"
      className="flex flex-col gap-2 border-t border-border bg-surface-1 px-4 pt-2.5 pb-3 phone:px-2 phone:py-2"
    >
      {/* On phones only the buttons show. On the
          one-screen layout this is the concept's 120px box: the latest result, its echo first, and a
          last line for `-- more (i/n) -- Space for next page`. It keeps that height whatever it holds,
          so running a command never resizes the scene above. CSS (`desk:`) switches the layout, so the
          server-rendered page and the hydrated one match. */}
      {/* A tap or click on a paged output shows the next page, so touch screens at desk sizes (an iPad
          in landscape) page it without a keyboard; links in it and a text selection keep theirs. The
          keyboard has Space and the paging button. */}
      {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions */}
      <div
        ref={frameRef}
        onClick={(event) => {
          if (!desk || pager.pages < 2) return;
          if (event.target instanceof Element && event.target.closest(SPACE_KEEPERS)) return;
          if (window.getSelection()?.isCollapsed === false) return;
          pager.advance();
        }}
        className={`relative desk:flex desk:h-30 desk:flex-col phone:hidden ${desk && pager.pages > 1 ? 'desk:cursor-pointer' : ''}`}
      >
        {/* Paging keys on the focusable log, the way the arrow keys scroll a scroll box. */}
        {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
        <div
          id={outputId}
          ref={outputRef}
          role="log"
          aria-live="off"
          aria-label="Terminal output"
          // Takes keyboard focus so the arrow keys scroll it, or, on the one-screen layout, Page Up and
          // Down page it (WCAG 2.1.1). Space is the document's: it pages from anywhere but a control.
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
          tabIndex={0}
          onScroll={onScroll}
          onKeyDown={(event) => {
            if (event.key !== ' ') pager.onKeyDown(event);
          }}
          className="terminal-output relative flex max-h-[max(var(--terminal-h),40vh)] flex-col overflow-auto rounded-md leading-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft desk:h-25 desk:max-h-none desk:shrink-0 desk:overflow-hidden"
        >
          <div ref={contentRef} className="flex flex-col gap-3 desk:gap-0">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className={`flex flex-col gap-1 desk:gap-0 ${entry === last ? '' : 'desk:hidden'}`}
              >
                <p className="font-mono text-sm whitespace-pre text-text-muted">{`$ ${echoOf(entry.input)}`}</p>
                <ResultView result={entry.result} base={base} />
              </div>
            ))}
          </div>
        </div>
        {desk && pager.pages > 1 && (
          // A button, so keyboard and touch reach the next page too; drawn as the concept's text line. Its
          // tap target is the whole output box above it (the click handler on the frame).
          <button
            type="button"
            onClick={pager.advance}
            className={`terminal-output hidden cursor-pointer self-start font-mono text-sm leading-5 whitespace-pre text-accent-soft desk:block ${focusRing}`}
          >
            {`-- more (${String(pager.page + 1)}/${String(pager.pages)}) -- Space for next page`}
          </button>
        )}
        {showJump && (
          <button
            type="button"
            onClick={() => {
              toBottom();
              outputRef.current?.focus();
            }}
            className={`${button('secondary')} absolute right-2 bottom-2`}
          >
            Jump to latest
          </button>
        )}
      </div>
      {status === 'error' && (
        <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
          <p className="text-status-failed">Unable to connect to the server: failed to load cluster data</p>
          <button
            type="button"
            onClick={() => {
              void loadSnapshot(snapshotHref);
            }}
            className={button('secondary')}
          >
            Retry
          </button>
        </div>
      )}
      {/* The concept's prompt row: `$` and a full-width input, nothing else. */}
      <div className="min-h-11 phone:hidden">{hydrated && <TerminalInput build={build} base={base} />}</div>
      {/* On phones the buttons stay links to the plain view until the details window ships (#179). */}
      <nav
        aria-label="Commands"
        onClickCapture={(event) => {
          if (!desk) event.stopPropagation();
        }}
      >
        <ul
          role="list"
          className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto desk:flex-wrap desk:overflow-visible"
        >
          {chips.map(({ label, command }) => (
            <li key={command} className="shrink-0">
              <RunLink run={`kubectl ${command}`} base={base} source="chip" className={commandChip()}>
                <span className="font-sans text-hint leading-tight font-medium text-text">{label}</span>{' '}
                <span className="font-mono text-chip text-text-muted phone:hidden">{`kubectl ${command}`}</span>
              </RunLink>
            </li>
          ))}
        </ul>
      </nav>
      <LiveRegion />
    </section>
  );
}
