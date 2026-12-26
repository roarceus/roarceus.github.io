import { useStore } from '@nanostores/react';
import { useLayoutEffect, useRef } from 'react';

import { letGo } from '@/components/ui/let-go';
import { plateButton } from '@/components/ui/recipes';
import { useHydrated } from '@/components/ui/useDesk';
import { useKeepFocus } from '@/components/ui/useKeepFocus';
import type { CommandChip } from '@/config/chips';
import { panelView } from '@/lib/commands/panel';
import { breakablePods, failingPods } from '@/lib/game/health';
import { $exploreOpen, closeExplore, openExplore } from '@/lib/state/controls';
import { $liveSnapshot } from '@/lib/state/game';
import { $panel, $panelOpen } from '@/lib/state/panel';
import { $steering } from '@/lib/state/scene';

import { RunLink } from './RunLink';

/**
 * The middle group at the bottom of the harbor (#359): `Explore`, which swaps for the sections in the same place, the
 * scene's `Take the helm`, and what a failing pod adds. At the helm only the scene's own part shows. The scene draws into
 * its slot from outside (`Scene3D`), so that stays in the page and empty here.
 *
 * Without JavaScript the ten links show in its place (global.css), and until the page is ready `Explore` leads to the
 * plain view.
 */

interface Props {
  base: string;
  chips: readonly CommandChip[];
  /** The visitor hid the buttons. */
  hidden?: boolean;
}

const Chevron = ({ d }: { d: string }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    className="size-4 shrink-0 fill-none stroke-current stroke-2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={d} />
  </svg>
);

export function ExploreBar({ base, chips, hidden = false }: Props) {
  const hydrated = useHydrated();
  const open = useStore($exploreOpen) && hydrated;
  const steering = useStore($steering);
  const live = useStore($liveSnapshot);
  const panel = useStore($panel);
  const panelOpen = useStore($panelOpen);
  const rootRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const keepFocus = useKeepFocus(rootRef, '[data-explore]');

  // Before the data is here every pod counts as healthy.
  const snapshot = hydrated ? live : undefined;
  const failing = snapshot !== undefined && failingPods(snapshot).length > 0;
  const breakable = snapshot === undefined || breakablePods(snapshot).length > 0;
  const shown = snapshot && panelOpen ? panelView(snapshot, panel?.target)?.run : undefined;

  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    (list?.querySelector<HTMLElement>('[aria-current]') ?? list?.querySelector<HTMLElement>('a'))?.focus();
  }, [open]);

  useLayoutEffect(() => {
    if (shown !== undefined)
      listRef.current
        ?.querySelector('[aria-current]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shown]);

  const link = ({ label, command, group }: CommandChip, className: string) => (
    <RunLink
      run={`kubectl ${command}`}
      base={base}
      source="chip"
      className={className}
      title={`kubectl ${command}`}
      current={group === 'section' && shown === `kubectl ${command}`}
    >
      {label}
    </RunLink>
  );

  return (
    <nav
      ref={rootRef}
      aria-label="Commands"
      data-group
      hidden={hidden}
      {...keepFocus}
      className="flex min-w-0 desk:plate"
    >
      {!steering &&
        (hydrated ? (
          <button
            type="button"
            data-explore
            data-cursor={open ? 'astern' : 'ahead'}
            aria-expanded={open}
            onClick={(event) => {
              if (!open) {
                openExplore();
                return;
              }
              letGo(event);
              closeExplore();
            }}
            className={`${plateButton()} ${open ? 'border-r border-border-strong' : ''}`}
          >
            {open ? (
              <>
                <Chevron d="m15 6-6 6 6 6" />
                <span className="sr-only">Explore</span>
              </>
            ) : (
              <>
                Explore
                <Chevron d="m9 6 6 6-6 6" />
              </>
            )}
          </button>
        ) : (
          <a href={`${base}plain/`} data-scripted className={plateButton()}>
            Explore
            <Chevron d="m9 6 6 6-6 6" />
          </a>
        ))}
      <ul
        ref={listRef}
        role="list"
        data-links
        hidden={!open}
        className="flex min-w-0 [scrollbar-width:none] desk:px-2.25 desk:max-[64rem]:px-1 phone:overflow-x-auto"
      >
        {chips
          .filter(({ group }) => !hydrated || (group === 'break' ? breakable : group !== 'heal'))
          .map((chip) => (
            <li
              key={chip.command}
              className={`flex shrink-0 ${hydrated && chip.group !== 'section' ? 'desk:hidden' : ''}`}
            >
              {link(chip, plateButton('section'))}
            </li>
          ))}
      </ul>
      <div hidden={open} className="contents">
        <div data-slot="helm" className="contents" />
      </div>
      {failing && !open && !steering && (
        // Phones: over the plate, where the window with the details leaves it free (DetailPanel). Sideways that's at the right.
        <div
          data-heal
          className="contents phone:plate phone:absolute phone:right-3 phone:bottom-full phone:mb-2.5 phone:landscape:right-auto phone:landscape:left-3"
        >
          {chips
            .filter(({ group }) => group === 'heal' || (group === 'break' && breakable))
            .sort((a) => (a.group === 'heal' ? -1 : 1))
            .map((chip) => (
              <span
                key={chip.command}
                className={chip.group === 'break' ? 'contents phone:hidden' : 'contents'}
              >
                {link(chip, plateButton(chip.group === 'heal' ? 'heal' : undefined))}
              </span>
            ))}
        </div>
      )}
    </nav>
  );
}
