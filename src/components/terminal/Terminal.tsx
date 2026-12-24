import { useStore } from '@nanostores/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { startCrumbs } from '@/components/cluster/crumbs';
import { startDeepLinks } from '@/components/cluster/deep-link';
import { startHeaderSize } from '@/components/cluster/header-size';
import { startMapSync } from '@/components/cluster/map-sync';
import { startPageRunLinks } from '@/components/cluster/page-run-links';
import { startSceneKeys } from '@/components/cluster/scene-keys';
import { startScene3d, startScene3dWithHook } from '@/components/cluster/scene3d/load';
import { startHealthPill } from '@/components/layout/health-pill';
import { button, commandChip, focusRing } from '@/components/ui/recipes';
import { useDesk, useHydrated } from '@/components/ui/useDesk';
import { usePager } from '@/components/ui/usePager';
import type { CommandChip } from '@/config/chips';
import { isEnabled } from '@/config/features';
import type { CommandContext, CommandResult } from '@/lib/commands/types';
import { echoOf } from '@/lib/parser/parse';
import { resetGame } from '@/lib/state/game';
import { takeResume } from '@/lib/state/reload';
import { runCommand, seedTerminal, setRunContext } from '@/lib/state/run';
import { $snapshot, loadSnapshot } from '@/lib/state/snapshot-loader';
import { $terminal, $terminalOpen, pageRows } from '@/lib/state/terminal';

import { startGameHook } from './game-hook';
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
  const outputId = useId();
  const open = useStore($terminalOpen) && hydrated;
  const frameRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  // Retry: the row stays while the data loads again, so it doesn't flicker to the buttons and back.
  const [retrying, setRetrying] = useState(false);
  const refocusRef = useRef(false);
  const failed = status === 'error' || retrying;
  // Nothing scrolls (ADR 0005): the output shows only the latest result and pages it like `less`, as
  // the concept does. Earlier commands come back with Up/Down in the input. Phones hide the output, and
  // `desk` is false until hydration, so the pager waits for it.
  const desk = useDesk();
  const last = entries.at(-1);
  const pager = usePager(outputRef, contentRef, desk && open, lastId);
  const pagerRef = useRef(pager);
  pagerRef.current = pager;

  useEffect(() => {
    if ($snapshot.get().status === 'idle') void loadSnapshot(snapshotHref);
  }, [snapshotHref]);

  // Retry had focus and the row is gone: the prompt on the desk, the first button (where Retry was) on phones.
  useEffect(() => {
    if (failed || !refocusRef.current) return;
    refocusRef.current = false;
    sectionRef.current?.querySelector<HTMLElement>(desk ? 'input' : 'nav a')?.focus();
  }, [failed, desk]);

  // ?run= deep links (design doc stage-3 §5.6). Here, after setRunContext, so runs use the page's base.
  useEffect(() => startDeepLinks(), []);
  // An outdated page reloaded to step inside a pod (#346).
  useEffect(() => {
    const command = takeResume();
    if (command !== undefined) void runCommand(command, 'link');
  }, []);
  // The top bar's Contact button runs `apply -f contact.yaml` in place (ADR 0005).
  useEffect(() => startPageRunLinks(), []);
  useEffect(() => startSceneKeys(), []);
  // The game resets on leaving `/` (design §2.8): no sequence step fires on the next page.
  useEffect(() => {
    document.addEventListener('astro:before-swap', resetGame);
    return () => {
      document.removeEventListener('astro:before-swap', resetGame);
      resetGame();
    };
  }, []);
  // The header's crumbs and the phone's Leave button over the map (#305).
  useEffect(() => startCrumbs(document.body), []);
  useEffect(() => startHeaderSize(document), []);
  useEffect(() => {
    const stops = [...document.querySelectorAll('[data-cluster-map]')].map(startMapSync);
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  // The top bar's health pill follows the game (#241).
  useEffect(() => {
    const pill = document.querySelector<HTMLElement>('[data-health-pill]');
    return pill ? startHealthPill(pill) : undefined;
  }, []);
  // The dashboard's GoatCounter page view (design §8). Other pages send theirs from `PageView.astro`;
  // one more module script on `/` made WebKit reveal it without its view transition (#231).
  useEffect(() => {
    void import('@/lib/analytics/goatcounter')
      .then(({ count }) => {
        count(location.pathname, { event: false });
      })
      .catch(() => undefined);
  }, []);
  // Test-only: e2e sets and reads the game through `window.__game` (the fixtures build only).
  useEffect(() => (isEnabled('fixtures') ? startGameHook() : undefined), []);
  // The lazy 3D scene (stage-4 Tasks 6 and 7b): it loads only where it can run. Everyone else keeps the map.
  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('[data-renderer]');
    if (!stage) return undefined;
    return isEnabled('fixtures') ? startScene3dWithHook(stage) : startScene3d(stage);
  }, []);

  // The concept's page size (inventory §8): the output box less one line for `-- more --`, never under
  // three lines. CSS draws the same (desk:h-25 in the desk:h-31 box) for the server render; this keeps
  // it right when the box or the line height differ (a larger default text size).
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const log = outputRef.current;
    // Folded, it has no height to measure.
    if (!frame || !log || !open) return;
    if (!desk) {
      log.style.height = '';
      return;
    }
    const line = Number.parseFloat(getComputedStyle(log).lineHeight) || 20;
    log.style.height = `${String(pageRows(frame.clientHeight, line) * line)}px`;
  }, [desk, open]);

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

  return (
    <section
      ref={sectionRef}
      aria-label="Terminal"
      className="flex flex-col gap-2 border border-border desk:rounded-2xl desk:bg-(--card) desk:p-2 phone:border-x-0 phone:border-b-0 phone:bg-surface-1 phone:px-2 phone:py-2"
    >
      {/* On phones only the buttons show; the details window has the output. On the
          one-screen layout this is the concept's 124px box, folded until it's needed: the latest result, its
          echo first, and a last line for `-- more (i/n) -- Space for next page`. Open, it keeps that height
          whatever it holds. CSS (`desk:`) switches the layout, so the server-rendered page and the hydrated
          one match. */}
      {/* A tap or click on a paged output shows the next page, so touch screens at desk sizes (an iPad
          in landscape) page it without a keyboard; links in it and a text selection keep theirs. The
          keyboard has Space and the paging button. */}
      {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions */}
      <div
        ref={frameRef}
        id={`${outputId}-box`}
        data-fold
        hidden={!open}
        onClick={(event) => {
          if (!desk || pager.pages < 2) return;
          if (event.target instanceof Element && event.target.closest(SPACE_KEEPERS)) return;
          if (window.getSelection()?.isCollapsed === false) return;
          pager.advance();
        }}
        data-cursor={desk && pager.pages > 1 ? 'ahead' : undefined}
        className="desk:flex desk:h-31 desk:flex-col desk:px-2 desk:pt-1 phone:hidden"
      >
        {/* Paging keys on the focusable log, the way the arrow keys scroll a scroll box. */}
        {/* eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions */}
        <div
          id={outputId}
          ref={outputRef}
          role="log"
          aria-live="off"
          aria-label="Terminal output"
          // Results added from here on fade in (global.css); the server-rendered one stays still (#208).
          data-motion={hydrated || undefined}
          // Takes keyboard focus so Page Up and Down page it (WCAG 2.1.1). Space is the document's: it
          // pages from anywhere but a control.
          // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key !== ' ') pager.onKeyDown(event);
          }}
          className="terminal-output relative flex flex-col overflow-hidden rounded-md leading-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft desk:h-25 desk:shrink-0"
        >
          <div ref={contentRef} className="flex flex-col">
            {entries.map((entry) => (
              <div key={entry.id} className={`flex flex-col ${entry === last ? '' : 'desk:hidden'}`}>
                {/* A game sequence's final lines are a new entry with no echo (design §3). */}
                {entry.source !== 'game' && (
                  <p className="font-mono text-sm whitespace-pre text-text-muted">{`$ ${echoOf(entry.input)}`}</p>
                )}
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
            data-cursor="ahead"
            onClick={pager.advance}
            className={`terminal-output hidden self-start font-mono text-sm leading-5 whitespace-pre text-accent-soft desk:block ${focusRing}`}
          >
            {`-- more (${String(pager.page + 1)}/${String(pager.pages)}) -- Space for next page`}
          </button>
        )}
      </div>
      {/* Always in the page, so screen readers announce the error when it comes in (stage-5 design §3).
          `contents`: no box, so an empty one adds no gap. On phones it takes the buttons' place. */}
      <div role="status" data-load-error className="contents">
        {failed && (
          <div className="flex items-center gap-3 font-mono text-sm">
            <p className="min-w-0 flex-1 text-status-failed desk:flex-none">
              Unable to connect to the server: failed to load cluster data
            </p>
            <button
              type="button"
              aria-disabled={retrying || undefined}
              data-cursor={retrying ? 'glass' : 'ring'}
              onClick={(event) => {
                if (retrying) return;
                refocusRef.current = document.activeElement === event.currentTarget;
                setRetrying(true);
                void loadSnapshot(snapshotHref).finally(() => {
                  setRetrying(false);
                });
              }}
              className={`${button('secondary')} shrink-0 aria-disabled:opacity-70`}
            >
              Retry
            </button>
          </div>
        )}
      </div>
      {/* The prompt row: `$`, the input, and the button that folds the output. */}
      <div className="flex min-h-11 gap-2 desk:pl-2 phone:hidden">
        {hydrated && (
          <>
            <div className="min-w-0 flex-1">
              <TerminalInput build={build} base={base} />
            </div>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`${outputId}-box`}
              data-cursor={open ? 'shut' : 'open'}
              onClick={() => {
                $terminalOpen.set(!open);
              }}
              className={`${button('secondary')} w-32 print:hidden`}
            >
              {open ? 'Hide terminal' : 'Show terminal'}
            </button>
          </>
        )}
      </div>
      <nav aria-label="Commands" className={failed ? 'phone:hidden' : undefined}>
        <ul
          role="list"
          className="flex [scrollbar-width:none] gap-1.5 overflow-x-auto desk:flex-wrap desk:overflow-visible desk:max-[73.75rem]:gap-1"
        >
          {chips.map(({ label, command, acts }) => (
            <li key={command} className="shrink-0 desk:flex-auto">
              <RunLink
                run={`kubectl ${command}`}
                base={base}
                source="chip"
                className={commandChip(acts)}
                title={`kubectl ${command}`}
              >
                {label}
              </RunLink>
            </li>
          ))}
        </ul>
      </nav>
      <LiveRegion />
    </section>
  );
}
