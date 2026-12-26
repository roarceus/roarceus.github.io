import { useStore } from '@nanostores/react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { startColorKey } from '@/components/cluster/color-key';
import { startCrumbs } from '@/components/cluster/crumbs';
import { startDeepLinks } from '@/components/cluster/deep-link';
import { startHeaderSize } from '@/components/cluster/header-size';
import { startMapSync } from '@/components/cluster/map-sync';
import { startPageRunLinks } from '@/components/cluster/page-run-links';
import { startSceneKeys } from '@/components/cluster/scene-keys';
import { startScene3d, startScene3dWithHook } from '@/components/cluster/scene3d/load';
import { startHealthPill } from '@/components/layout/health-pill';
import { button, focusRing, plateButton } from '@/components/ui/recipes';
import { useDesk, useHydrated } from '@/components/ui/useDesk';
import { useKeepFocus } from '@/components/ui/useKeepFocus';
import { usePager } from '@/components/ui/usePager';
import type { CommandChip } from '@/config/chips';
import { isEnabled } from '@/config/features';
import type { CommandContext, CommandResult } from '@/lib/commands/types';
import { breakablePods } from '@/lib/game/health';
import { echoOf } from '@/lib/parser/parse';
import { $controlsHidden, $exploreOpen } from '@/lib/state/controls';
import { $liveSnapshot, resetGame } from '@/lib/state/game';
import { takeResume } from '@/lib/state/reload';
import { runCommand, seedTerminal, setRunContext } from '@/lib/state/run';
import { $steering } from '@/lib/state/scene';
import { $snapshot, loadSnapshot } from '@/lib/state/snapshot-loader';
import { $terminal, $terminalOpen, pageRows } from '@/lib/state/terminal';

import { ExploreBar } from './ExploreBar';
import { startGameHook } from './game-hook';
import { HideButtons } from './HideButtons';
import { LiveRegion } from './LiveRegion';
import { ResultView } from './ResultView';
import { RunLink } from './RunLink';
import { TerminalInput } from './TerminalInput';

/**
 * The harbor's controls (#359, design doc stage-3 §5.4): three small groups along the bottom. At the left the prompt,
 * with the terminal over it while it's open; in the middle `Explore` and the helm; at the right the view's own buttons.
 * Phones have the last two on one plate, and no prompt. The server renders the first output, and the sections as links
 * to the plain view for a page without JavaScript; hydration turns them into commands. Every run goes through
 * `runCommand`, and `lib/state/controls.ts` says what folds what.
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
  // Phones have no button that would bring them back.
  const hidden = useStore($controlsHidden) && desk;
  const steering = useStore($steering);
  const exploring = useStore($exploreOpen);
  const live = useStore($liveSnapshot);
  const breakable = live === undefined || breakablePods(live).length > 0;
  const keepFocus = useKeepFocus(sectionRef, 'input');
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
    sectionRef.current?.querySelector<HTMLElement>(desk ? 'input' : '[data-explore]')?.focus();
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
  useEffect(() => {
    const key = document.querySelector<HTMLElement>('ul[data-scene-overlay]');
    return key ? startColorKey(key) : undefined;
  }, []);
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
      // Between the groups a click goes through to the sea.
      className="pointer-events-none relative flex items-end gap-3 desk:flex-wrap phone:justify-center phone:px-3"
    >
      {/* Always in the page, so screen readers announce the error when it comes in (stage-5 design §3).
          `contents`: no box, so an empty one adds no gap. On a line of its own: hidden buttons never hide it. On phones it takes the buttons' place. */}
      <div role="status" data-load-error className="contents">
        {failed && (
          <div
            data-group
            className="pointer-events-auto flex basis-full items-center gap-3 rounded-[0.625rem] border border-border-strong bg-(--card) p-2 pl-3.25 font-mono text-sm desk:flex-none desk:basis-auto desk:self-start"
          >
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
      {/* No wider than its share, which it keeps while it's hidden, so the middle group stays in the middle; the open
          terminal reaches over that, and grows for a table, whose words never break. */}
      <div className="min-w-24 flex-1 basis-0 phone:hidden">
        <div hidden={hidden || (steering && !open)} className="flex flex-col gap-2">
          <div
            id={`${outputId}-box`}
            data-fold
            data-group
            hidden={!open}
            {...keepFocus}
            className="pointer-events-auto flex w-[min(35rem,48vw)] flex-col gap-1.5 rounded-[0.625rem] border border-border-strong bg-(--card) px-3.25 py-2.5 has-[[data-latest]_table]:w-max has-[[data-latest]_table]:max-w-[calc(100vw-3rem)] has-[[data-latest]_table]:min-w-[min(35rem,48vw)]"
          >
            {/* The concept's 124px box: the latest result, its echo first, and a last line for
            `-- more (i/n) -- Space for next page`. It keeps that height whatever it holds. */}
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
              data-cursor={desk && pager.pages > 1 ? 'ahead' : undefined}
              className="desk:flex desk:h-31 desk:flex-col"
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
                    <div
                      key={entry.id}
                      data-latest={entry === last || undefined}
                      className={`flex flex-col ${entry === last ? '' : 'desk:hidden'}`}
                    >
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
            <p className="flex flex-wrap items-center gap-2 font-sans text-[0.8125rem] text-text-muted print:hidden">
              Or try
              {chips
                .filter(({ group }) => group === 'pod' || (group === 'break' && breakable))
                .map(({ label, command }) => (
                  <RunLink
                    key={command}
                    run={`kubectl ${command}`}
                    base={base}
                    source="chip"
                    title={`kubectl ${command}`}
                    className={`inline-flex min-h-7.5 items-center rounded-md border border-border-strong px-2.5 font-medium text-text transition-colors duration-ui hover:border-accent-soft hover:text-accent pointer-coarse:min-h-11 ${focusRing}`}
                  >
                    {label}
                  </RunLink>
                ))}
            </p>
          </div>
          {/* The prompt: `$`, the input, and the arrow that opens and closes the terminal over it. At rest it's as wide as
            the words in it, and open as wide as its share, since commands are longer. */}
          <div
            data-scripted
            data-group
            className={`plate relative w-full transition-colors duration-ui hover:outline-accent-soft has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-accent-soft print:hidden ${open ? '' : 'max-w-53 pointer-coarse:max-w-64'}`}
          >
            {hydrated && (
              <>
                <TerminalInput build={build} base={base} />
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`${outputId}-box`}
                  aria-label={open ? 'Hide terminal' : 'Show terminal'}
                  title={open ? 'Hide terminal' : 'Show terminal'}
                  data-cursor={open ? 'shut' : 'open'}
                  onClick={() => {
                    $terminalOpen.set(!open);
                  }}
                  className={`${plateButton()} px-0!`}
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="size-4 fill-none stroke-current stroke-2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={open ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'} />
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {/* Phones have one plate for both. */}
      <div
        data-plate
        data-group
        className={`max-w-full print:hidden desk:contents phone:plate ${failed ? 'phone:hidden' : ''}`}
      >
        <ExploreBar base={base} chips={chips} hidden={hidden} />
        <div data-scripted className="flex desk:min-w-max desk:flex-1 desk:basis-0 desk:justify-end">
          <div data-group className={`flex desk:plate ${exploring ? 'phone:hidden' : ''}`}>
            <div hidden={hidden} className="contents">
              {/* Pause and sound, which the scene draws in here. */}
              <div data-slot="view" className="contents" />
            </div>
            {hydrated && <HideButtons />}
          </div>
        </div>
      </div>
      <LiveRegion />
    </section>
  );
}
