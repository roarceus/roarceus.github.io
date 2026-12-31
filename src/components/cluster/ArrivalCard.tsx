import { useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { CARD_KEY, onOther, otherOpen } from '@/lib/state/intro';
import { runCommand } from '@/lib/state/run';
import { $intro, $sceneMode } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminalOpen, announce } from '@/lib/state/terminal';
import { onDesk } from '@/lib/utils/screen';

/** The stamp stays this long, then the card is on its way out for `OUT`, and what was asked for starts after `GO`. */
const STAMP_MS = 900;
const GO_MS = 450;
const OUT_MS = 800;
/** After the arrival's own words, which a screen reader reads then. */
const SAY_MS = 1500;

const ANSWERS = {
  hiring: {
    name: 'Hiring',
    hint: () => 'experience and resume',
    stamp: 'WELCOME ABOARD',
    go: () => void runCommand('kubectl get nodes', 'link'),
  },
  looking: {
    name: 'Looking around',
    hint: () => 'show me the harbor',
    stamp: 'ALL ASHORE',
    go: () => {
      if ($sceneMode.get().mode === '3d') $intro.set('turn');
    },
  },
  kubectl: {
    name: 'Here for the kubectl',
    hint: () => (onDesk() ? 'open the terminal' : 'list the pods'),
    stamp: 'ACCESS GRANTED',
    go: () => {
      if (!onDesk()) {
        void runCommand('kubectl get pods -n projects', 'link');
        return;
      }
      $terminalOpen.set(true);
      document.querySelector<HTMLElement>('[data-dock] input')?.focus();
    },
  },
} as const;
type Answer = keyof typeof ANSWERS;

const RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--scene-booth-teal)';

interface Props {
  data: ClusterSnapshot;
  picked: Answer | undefined;
  leaving: boolean;
  onPick: (answer: Answer) => void;
  onClose: () => void;
}

/** The card itself, on the booth's paper: what this site is, and three ways in. */
function ArrivalCard({ data, picked, leaving, onPick, onClose }: Props) {
  const { intro, nodes, profile } = data;
  const details = [
    ['Vessel', 'kubectl'],
    ['Berth', nodes.find(({ cordoned }) => !cordoned)?.name],
    ['In port', `${String(nodes.length)} islands`],
    ['Cargo', `${String(nodes.reduce((sum, { pods }) => sum + pods.length, 0))} containers`],
  ];
  // As a stamp has it, and the same in every browser.
  const [today] = useState(() => new Date().toDateString());
  const [, month = '', day = '', year = ''] = today.split(' ');
  return (
    <section
      data-arrival-card
      data-group
      aria-label="Arrival card"
      inert={leaving}
      className={`pointer-events-auto relative z-dock col-start-1 row-start-1 self-end rounded-md bg-(--scene-booth-paper) font-sans text-(--scene-booth-ink) shadow-2xl transition-[translate,rotate,opacity] duration-700 ease-out starting:translate-y-[130%] starting:rotate-3 starting:opacity-0 print:hidden desk:mb-7 desk:ml-6 desk:w-96 desk:justify-self-start phone:mx-3 phone:mt-3 phone:mb-4 phone:upright:max-w-96 short:mt-0 short:mb-1 ${leaving ? 'translate-y-[130%] rotate-3 opacity-0' : '-rotate-[1.2deg] phone:-rotate-[0.6deg]'}`}
    >
      <div
        className={`relative px-4.5 pt-4 pb-4.5 before:pointer-events-none before:absolute before:inset-1.5 before:rounded-sm before:border-[1.5px] before:border-(--scene-booth-ink)/20 phone:px-3.5 phone:pt-3 phone:pb-3.5 short:grid short:grid-cols-2 short:gap-x-4`}
      >
        <div>
          <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-(--scene-booth-ink) pb-1.75">
            <p className="font-mono text-[0.6875rem] leading-[1.35] font-bold tracking-[0.08em]">
              <span className="block">{`PORT OF ${profile.name.toUpperCase()}`}</span>
              <span className="block">ARRIVAL CARD</span>
            </p>
            {/* On the paper, where it covers nothing (#404): drawn small, with 44px to press. */}
            <button
              type="button"
              data-cursor="shut"
              onClick={onClose}
              className="group relative z-1 -my-3 flex min-h-11 min-w-11 shrink-0 items-center justify-center focus-visible:outline-none"
            >
              <span className="rounded-xs border-[1.5px] border-(--scene-booth-ink) bg-(--scene-booth-field) px-2.5 py-0.5 text-[0.8125rem] leading-5 font-semibold group-hover:bg-(--scene-card-hover) group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-(--scene-booth-teal)">
                Close
              </span>
            </button>
          </div>
          <h2 className="mt-2.75 mb-1.25 text-[1.3125rem] leading-tight font-extrabold tracking-tight phone:mt-2 phone:mb-0.75 phone:text-lg">
            {intro.title}
          </h2>
          <p className="text-sm leading-[1.45] font-medium phone:text-[0.8125rem]">{intro.text}</p>
          <dl className="mt-2.75 mb-0.75 grid grid-cols-2 gap-x-2.5 gap-y-0.5 font-mono text-xs max-[23rem]:grid-cols-1 phone:mt-2 phone:mb-0 phone:text-[0.6875rem] [@media(max-height:480px)]:max-[50rem]:hidden [@media(max-height:600px)]:upright:hidden">
            {details.map(([name, value]) => (
              <div key={name} className="flex gap-2.5">
                <dt className="w-14 shrink-0 font-medium text-(--scene-booth-faded)">{name}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className="mt-2 mb-1.75 font-mono text-[0.6875rem] font-bold tracking-[0.06em] short:mt-0 [@media(max-height:340px)]:phone:sr-only">
            PURPOSE OF VISIT
          </h3>
          <div className="relative z-1 grid gap-1.5">
            {(Object.keys(ANSWERS) as Answer[]).map((key) => (
              <button
                key={key}
                type="button"
                data-cursor="hook"
                aria-disabled={(picked !== undefined && picked !== key) || undefined}
                onClick={() => {
                  onPick(key);
                }}
                className={`flex min-h-11 items-center gap-2.5 rounded-sm border-[1.5px] border-(--scene-booth-ink) bg-(--scene-booth-field) px-3 text-left text-sm font-semibold hover:bg-(--scene-card-hover) ${RING}`}
              >
                <span
                  aria-hidden="true"
                  className={`size-3.75 shrink-0 rounded-xs border-[1.5px] border-(--scene-booth-ink) ${picked === key ? 'bg-(--scene-booth-stamp) outline-2 -outline-offset-[3.5px] outline-(--scene-booth-field)' : ''}`}
                />
                {ANSWERS[key].name}{' '}
                <span className="ml-auto text-xs font-medium text-(--scene-booth-faded) max-[22.4375rem]:hidden [@media(max-height:480px)]:max-[50rem]:hidden">
                  {ANSWERS[key].hint()}
                </span>
              </button>
            ))}
          </div>
        </div>
        {picked && (
          <p
            data-stamp
            className="pointer-events-none absolute top-21 right-3 z-2 -rotate-13 rounded-lg border-4 border-double border-(--scene-booth-stamp) bg-(--scene-booth-paper)/95 px-3.5 py-2 text-center font-mono text-[1.1875rem] leading-[1.1] font-extrabold text-(--scene-booth-stamp) transition-[scale,opacity] duration-ui ease-in starting:scale-[2.4] starting:opacity-0"
          >
            {ANSWERS[picked].stamp}
            <span className="block text-[0.625rem] tracking-widest">
              {`${day} ${month} ${year}`.toUpperCase()}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

function seeCard(): void {
  try {
    sessionStorage.setItem(CARD_KEY, '1');
  } catch {
    // Not stored: the next page gets it again.
  }
}

/**
 * Shows the card once the harbor, or the map in its place, is there, and takes it away when it's answered, closed, or
 * something else needs the room. It never takes the focus: it comes next after the header, and a live region says so.
 */
export function greet(): () => void {
  const slot = document.querySelector('[data-card-slot]');
  const page = document.documentElement;
  let root: Root | undefined;
  let picked: Answer | undefined;
  let leaving = false;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let unlisten: (() => void)[] = [];
  const later = (run: () => void, ms: number) => {
    timers.push(setTimeout(run, ms));
  };
  const deafen = () => {
    for (const stop of unlisten) stop();
    unlisten = [];
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  };
  const stop = () => {
    deafen();
    root?.unmount();
    root = undefined;
    if ($intro.get() === 'card') $intro.set(undefined);
  };

  const leave = (then?: () => void) => {
    if (leaving) return;
    deafen();
    leaving = true;
    const active = document.activeElement;
    if (slot?.contains(active)) {
      // A mouse left it on the button; a ring around my name would only surprise it.
      if (active?.matches(':focus-visible'))
        document.getElementById('cluster-heading')?.focus({ preventScroll: true });
      else (active as HTMLElement).blur();
    }
    draw();
    $intro.set(undefined);
    if (then) later(then, GO_MS);
    later(stop, OUT_MS);
  };
  const close = () => {
    seeCard();
    leave();
  };
  const draw = () => {
    const { data } = $snapshot.get();
    if (data)
      root?.render(
        <ArrivalCard
          data={data}
          picked={picked}
          leaving={leaving}
          onClose={close}
          onPick={(answer) => {
            if (picked) return;
            picked = answer;
            seeCard();
            draw();
            later(() => {
              leave(ANSWERS[answer].go);
            }, STAMP_MS);
          }}
        />,
      );
  };

  const show = () => {
    const { data } = $snapshot.get();
    if (!slot || !data || root || page.hasAttribute('data-hold3d')) return;
    deafen();
    // Not this time, then.
    if (otherOpen()) return;
    unlisten.push(onOther(close));
    root = createRoot(slot);
    draw();
    $intro.set('card');
    later(() => {
      announce(`Arrival card: ${data.intro.title} ${data.intro.text}`);
    }, SAY_MS);
    const listening = new AbortController();
    const options = { capture: true, signal: listening.signal };
    unlisten.push(() => {
      listening.abort();
    });
    document.addEventListener(
      'pointerdown',
      ({ target }) => {
        if (!picked && target instanceof Node && !slot.contains(target)) close();
      },
      options,
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
        // Before the page's own, which would also clear a filter.
        event.preventDefault();
        close();
      },
      options,
    );
  };
  // The 2D map shows once the page no longer waits for the 3D scene.
  const watcher = new MutationObserver(show);
  watcher.observe(page, { attributeFilter: ['data-hold3d'] });
  unlisten.push(() => {
    watcher.disconnect();
  }, $snapshot.listen(show));
  show();
  return stop;
}
