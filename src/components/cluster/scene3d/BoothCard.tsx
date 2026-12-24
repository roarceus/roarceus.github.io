import { useStore } from '@nanostores/react';
import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import { focusRing } from '@/components/ui/recipes';
import type { Line } from '@/lib/commands/types';
import { CONTACT_NOTICE } from '@/lib/contact/notice';
import type { SubmitResult } from '@/lib/contact/submit';
import type { ContactField } from '@/lib/contact/validate';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { $booth, boothOpener, leaveBooth, type BoothView } from '@/lib/state/booth';
import { $snapshot } from '@/lib/state/snapshot-loader';
import type { Cursor } from '@/lib/utils/cursor';
import { newTab, url } from '@/lib/utils/url';

import { contactState, useContact } from '../useContact';

/**
 * What I say and hand out at the booth on `personal` (#344): the hello over a signpost, a postcard to write, the short
 * resume, and the notice board. Every word is content (`booth.yaml`, and each role's own `booth`). Loaded when the
 * visitor gets there. The card on screen takes the focus, and gives it back.
 */

const RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--scene-booth-teal)';
const PAPER = 'bg-(--scene-booth-paper) text-(--scene-booth-ink)';
const TEXT_BUTTON = `min-h-11 shrink-0 px-2 font-mono text-xs whitespace-nowrap underline ${RING}`;
const INK = `w-full rounded-none bg-transparent font-sans text-(--scene-booth-ink) placeholder:text-(--scene-booth-faded) focus-visible:bg-(--scene-booth-field) ${RING}`;
const RULE = 'border-(--scene-booth-rule)';

/** A painted plank on the signpost, cut to an arrow. Each hangs a little differently. */
const TILTS = [
  { tilt: -2.2, shift: 0 },
  { tilt: 1.4, shift: 14 },
  { tilt: -1.2, shift: 4 },
  { tilt: 2, shift: 18 },
  { tilt: -1.6, shift: 8 },
] as const;
const RIGHT = 'polygon(0 6%, 3% 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 2% 100%, 0 92%)';
const LEFT = 'polygon(22px 0, 98% 0, 100% 8%, 100% 94%, 97% 100%, 22px 100%, 0 50%)';

type PlankProps = { children: ReactNode } & (
  | { at: number; href: string; view?: never; cursor?: never }
  | { at: number; view: BoothView; href?: never; cursor: Cursor }
  /** One that points back: without `at` it's the dark one. */
  | { at?: never; view: BoothView | undefined; href?: never; cursor: Cursor }
);

function Plank({ at, children, href, view, cursor }: PlankProps) {
  const back = at === undefined;
  const { tilt, shift } = back ? { tilt: 1, shift: 0 } : (TILTS[at % TILTS.length] ?? TILTS[0]);
  const name = back ? 'back' : String((at % TILTS.length) + 1);
  const style = {
    '--tilt': `${String(tilt)}deg`,
    marginLeft: shift,
    color: `var(--scene-booth-plank-ink-${name})`,
    clipPath: back ? LEFT : RIGHT,
    // The wood's grain, under the paint.
    background: `repeating-linear-gradient(177deg, transparent 0 9px, rgb(0 0 0 / 9%) 9px 10px, transparent 10px 17px), var(--scene-booth-plank-${name})`,
  } as CSSProperties;
  const look = `relative flex min-h-11 w-[calc(100%-18px)] items-center gap-2.5 phone:gap-1.5 ${back ? 'pr-4 pl-8' : 'pr-8 pl-4 phone:pr-6 phone:pl-2.5'} py-2 text-left font-mono text-[0.95rem] leading-tight font-bold phone:text-sm rotate-(--tilt) motion-safe:transition-transform motion-safe:duration-ui hover:rotate-0 ${back ? 'motion-safe:hover:-translate-x-1.5' : 'motion-safe:hover:translate-x-2'} focus-visible:rotate-0 focus-visible:outline-3 focus-visible:-outline-offset-6 focus-visible:outline-current`;
  const nail = (
    <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-black/55 phone:hidden" />
  );
  return href === undefined ? (
    <button
      type="button"
      data-plank={view}
      data-cursor={cursor}
      onClick={() => {
        if (view === undefined) leaveBooth();
        else $booth.set(view);
      }}
      className={look}
      style={style}
    >
      {nail}
      {children}
    </button>
  ) : (
    <a href={href} {...newTab(href)} className={look} style={style}>
      {nail}
      {children}
      <span aria-hidden="true" className="ml-auto text-xs">
        &#8599;
      </span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Hello({ booth, profile }: ClusterSnapshot) {
  const { github, linkedin } = profile.links;
  return (
    <>
      <div
        className={`${PAPER} relative rounded-2xl p-3.5 shadow-2xl phone:p-3 desk:[@media(max-height:760px)]:py-2`}
      >
        <span
          aria-hidden="true"
          className="absolute top-7 -left-4 border-y-10 border-r-18 border-y-transparent border-r-(--scene-booth-paper) phone:-top-4 phone:left-1/2 phone:border-x-10 phone:border-t-0 phone:border-b-18 phone:border-x-transparent phone:border-b-(--scene-booth-paper)"
        />
        <h2 className="text-lg font-bold">{booth.hello.title}</h2>
        <p className="text-sm">{booth.hello.text}</p>
      </div>
      <div className="relative mt-3 grid gap-2.5 phone:grid-cols-2 phone:gap-x-1 phone:[@media(max-height:500px)]:grid-cols-3 phone:[@media(max-height:600px)]:mt-1 phone:[@media(max-height:600px)]:gap-y-1 desk:[@media(max-height:760px)]:mt-2 desk:[@media(max-height:760px)]:gap-1">
        <span
          aria-hidden="true"
          className="absolute -top-3 -bottom-1 left-[42%] w-4 bg-[linear-gradient(90deg,var(--scene-booth-post-dark),var(--scene-booth-frame)_45%,var(--scene-booth-plank-back))] phone:hidden"
        />
        <Plank at={0} view="postcard" cursor="bottle">
          Send a postcard
        </Plank>
        <Plank at={1} view="resume" cursor="chart">
          Short resume
        </Plank>
        <Plank at={2} href={github}>
          GitHub
        </Plank>
        <Plank at={3} href={linkedin}>
          LinkedIn
        </Plank>
        <Plank at={4} view="now" cursor="hook">
          What I&apos;m up to
        </Plank>
        <Plank view={undefined} cursor="astern">
          Leave the booth
        </Plank>
      </div>
    </>
  );
}

function Back({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      data-cursor="astern"
      onClick={() => {
        $booth.set('hello');
      }}
      className={TEXT_BUTTON}
    >
      {children}
    </button>
  );
}

function Resume({ booth: { stops, skills, certified }, profile }: ClusterSnapshot) {
  const resume = url(profile.resume);
  return (
    <>
      <div className="flex items-start justify-between gap-3 border-b-2 border-dashed border-(--scene-booth-dash) pb-2">
        <div>
          <h2 className="text-xl font-bold">{profile.name}, the short version</h2>
          <p className="text-sm">{profile.title}</p>
        </div>
        <Back>Roll it up</Back>
      </div>
      <ol className="mt-2.5">
        {stops.map(({ when, where, what, points }, i) => (
          <li key={`${where} ${when}`} className="relative pb-2 pl-7">
            {i < stops.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-3 -bottom-2 left-[0.45rem] border-l-2 border-dashed border-(--scene-booth-teal)"
              />
            )}
            <span
              aria-hidden="true"
              className={`absolute top-1 left-0 size-4 rounded-full border-2 border-(--scene-booth-teal) ${i === 0 ? 'bg-(--scene-booth-orange)' : 'bg-(--scene-booth-paper)'}`}
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="text-sm font-bold">{where}</h3>
              <span className="font-mono text-xs">{when}</span>
            </div>
            <p className="text-sm">{what}</p>
            {points.length > 0 && (
              <ul className="list-disc pl-4 text-xs leading-5">
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p className="border-t-2 border-dashed border-(--scene-booth-dash) pt-2 text-xs leading-5">
        <b>On board:</b> {skills.join(', ')}.
        {certified.length > 0 && (
          <>
            {' '}
            <b>Certified:</b> {certified.join(', ')}.
          </>
        )}
      </p>
      <a
        href={resume}
        {...newTab(resume)}
        className={`mt-2 flex min-h-11 items-center justify-center rounded-full bg-(--scene-booth-teal) px-4 font-mono text-sm font-bold text-(--scene-booth-paper) hover:bg-(--scene-booth-teal-dark) ${RING}`}
      >
        Full resume (PDF)
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </>
  );
}

const NOTES = [
  '-rotate-1 bg-(--scene-booth-paper) text-(--scene-booth-ink)',
  'rotate-1 bg-(--scene-booth-note) text-(--scene-booth-note-ink)',
];

function Board({ booth }: ClusterSnapshot) {
  return (
    <>
      <h2 className="sr-only">What I&apos;m up to</h2>
      <ul className="grid gap-2.5">
        {booth.board.map(({ label, text }, i) => (
          <li key={label} className={`p-2.5 text-sm shadow-md ${NOTES[i % NOTES.length] ?? ''}`}>
            <b>{label}:</b> {text}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid">
        <Plank view="hello" cursor="astern">
          Back to the counter
        </Plank>
      </div>
    </>
  );
}

/** A postcard outlives its card, half-written or on its way: the visitor may leave the booth and come back. */
const postcard = contactState();

function resultLines(result: SubmitResult, email: string): Line[] {
  switch (result) {
    case 'sent':
      return [{ text: 'Sent! Your postcard is on its way to me.', tone: 'ok' }];
    case 'invalid':
      return [
        { text: 'Not sent: it was turned down. Check what you wrote, then send it again.', tone: 'error' },
      ];
    case 'offline':
      return [
        {
          text: "Not sent: you seem to be offline. Every word is still here, so send it again when you're back.",
          tone: 'error',
        },
      ];
    case 'server-error':
      return [
        { text: 'Not sent: something went wrong on my end. Send it again, or email me:', tone: 'error' },
        { text: email, href: `mailto:${email}` },
      ];
  }
}

function Postcard({ profile }: ClusterSnapshot) {
  const { invalid, sending, report, onSubmit, botcheckRef, control } = useContact({
    input: 'kubectl apply -f contact.yaml',
    invalidLines: (_field, _value, hint) => [{ text: hint, tone: 'error' }],
    resultLines: (result) => resultLines(result, profile.links.email),
    kept: postcard,
  });
  const saidId = useId();
  const field = (name: ContactField) => ({
    ...control(name),
    'aria-describedby': name === invalid ? saidId : undefined,
  });
  return (
    <form noValidate onSubmit={onSubmit}>
      <div className={`flex items-center justify-between border-b font-mono text-xs ${RULE}`}>
        <h2>POSTCARD from the harbor</h2>
        <Back>Back</Back>
      </div>
      <div className="grid gap-4 pt-3 desk:grid-cols-[1.3fr_1px_1fr] phone:gap-2">
        <label className="block text-xs">
          Message
          <textarea
            {...field('message')}
            rows={6}
            placeholder="Hi Sohan, I found your harbor..."
            className={`${INK} mt-1 resize-none [background-image:repeating-linear-gradient(transparent_0_31px,var(--scene-booth-rule)_31px_32px)] text-base leading-8 phone:h-24`}
          />
        </label>
        <span aria-hidden="true" className="bg-(--scene-booth-rule) phone:hidden" />
        <div className="flex flex-col gap-3 phone:gap-2">
          <div className="flex items-start justify-between gap-3 phone:hidden">
            <p className="font-mono text-xs leading-5">
              To: {profile.name}
              <br />
              svc/sohan, node/personal
            </p>
            <span
              aria-hidden="true"
              className="grid h-16 w-14 shrink-0 place-items-center border-2 border-dashed border-(--scene-booth-paper) bg-(--scene-booth-teal) text-center font-mono text-[0.6rem] text-(--scene-booth-paper) outline-1 outline-(--scene-booth-teal)"
            >
              1 pod
              <br />
              POST
            </span>
          </div>
          <label className="block border-b border-(--scene-booth-line) text-xs">
            Your name
            <input {...field('name')} autoComplete="name" className={`${INK} min-h-11 text-base`} />
          </label>
          <label className="block border-b border-(--scene-booth-line) text-xs">
            Your email
            <input
              {...field('email')}
              type="email"
              autoComplete="email"
              className={`${INK} min-h-11 text-base`}
            />
          </label>
          {/* Honeypot: people never see it, bots fill it in. */}
          <input
            ref={botcheckRef}
            type="checkbox"
            name="botcheck"
            className="hidden"
            tabIndex={-1}
            autoComplete="off"
          />
          <button
            type="submit"
            // Not `disabled`, which would drop keyboard focus.
            aria-disabled={sending || undefined}
            data-cursor={sending ? 'glass' : 'bottle'}
            className={`min-h-11 rounded-sm border-2 border-(--scene-booth-stamp) font-mono text-sm font-bold text-(--scene-booth-stamp) uppercase desk:rotate-2 ${RING}`}
          >
            {sending ? 'Sending...' : 'Stamp and send'}
          </button>
        </div>
      </div>
      {/* The terminal's live region already reads it out. */}
      <div id={saidId} role="status" aria-live="off" className="text-sm font-bold not-empty:pt-3">
        {report.map(({ text, tone, href }) =>
          href === undefined ? (
            <p
              key={text}
              className={tone === 'ok' ? 'text-(--scene-booth-teal)' : 'text-(--scene-booth-stamp)'}
            >
              {text}
            </p>
          ) : (
            <a
              key={text}
              href={href}
              {...newTab(href)}
              className={`inline-flex min-h-11 items-center underline ${RING}`}
            >
              {text}
            </a>
          ),
        )}
      </div>
      <p className="pt-3 text-xs leading-5 phone:pt-1">
        {CONTACT_NOTICE}{' '}
        <a
          href={url('privacy/')}
          target="_blank"
          rel="noopener"
          data-cursor="hook"
          className={`underline phone:py-3.5 ${RING}`}
        >
          Privacy<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </form>
  );
}

/** Each card: its name, what's on it, and how it looks. */
const CARDS: Record<BoothView, { name: string; Body: (props: ClusterSnapshot) => ReactNode; look: string }> =
  {
    hello: {
      name: "Sohan's booth",
      Body: Hello, // Its padding is for the bubble's tail and the tilted planks, which scrolling would cut off.
      look: 'overflow-y-auto pb-1 desk:right-6 desk:w-[21rem] desk:pr-2 desk:pl-5 phone:pt-4',
    },
    postcard: {
      name: 'Postcard to Sohan',
      Body: Postcard,
      look: `${PAPER} overflow-y-auto rounded-sm p-4 pt-2 shadow-2xl desk:right-6 desk:w-[38rem] desk:-rotate-1`,
    },
    resume: {
      name: 'Short resume',
      Body: Resume,
      look: `${PAPER} overflow-y-auto rounded-sm border-y-8 border-(--scene-booth-roll) p-4 shadow-2xl desk:right-6 desk:w-[35rem]`,
    },
    now: {
      name: "What I'm up to",
      Body: Board,
      look: 'overflow-y-auto rounded-sm border-8 border-(--scene-booth-frame) bg-(--scene-booth-cork) p-4 desk:right-6 desk:w-80 phone:p-3',
    },
  };

/** The focus goes back to what opened the booth, or to the scene's heading where that's gone. */
function giveBack(opener: HTMLElement | undefined) {
  const heading = document.getElementById('cluster-heading');
  opener?.focus();
  if (!opener || document.activeElement !== opener) {
    heading?.focus();
    return;
  }
  // A turned phone draws a new scene, whose list has no row for the booth yet.
  setTimeout(() => {
    if (!opener.isConnected && document.activeElement === document.body) heading?.focus();
  });
}

export function BoothCard() {
  const view = useStore($booth);
  const snapshot = useStore($snapshot);
  const ref = useRef<HTMLElement>(null);
  const beforeRef = useRef<BoothView>(undefined);

  // The focus moves here by script, so the browser can't tell a mouse from a keyboard, and drew its ring for both.
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const by = (pointer: boolean) => card.toggleAttribute('data-pointer', pointer);
    by(!document.activeElement?.matches(':focus-visible'));
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    document.addEventListener('pointerdown', () => by(true), options);
    document.addEventListener('keydown', () => by(false), options);
    return () => {
      listeners.abort();
    };
  }, []);

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card || view === undefined) return;
    // Back at the counter, focus goes to the plank it left from.
    const plank =
      view === 'hello' && beforeRef.current
        ? card.querySelector<HTMLElement>(`[data-plank="${beforeRef.current}"]`)
        : undefined;
    beforeRef.current = view;
    (plank ?? card).focus({ preventScroll: true });
  }, [view]);

  useLayoutEffect(() => {
    const card = ref.current;
    return () => {
      // Someone who typed a command, or opened another card, is there already.
      if (!card?.contains(document.activeElement)) return;
      giveBack(boothOpener());
    };
  }, []);

  if (view === undefined || snapshot.status !== 'ready') return null;
  const { name, Body, look } = CARDS[view];
  return (
    <section
      ref={ref}
      data-booth
      tabIndex={-1}
      aria-label={name}
      className={`pointer-events-auto absolute z-dock desk:top-[calc(var(--header,7rem)+0.75rem)] desk:max-h-[calc(100%-var(--header,7rem)-var(--dock,0px)-4.75rem)] phone:inset-x-3 phone:bottom-3 phone:max-h-[calc(100%-5rem)] ${look} ${focusRing} data-pointer:outline-none! data-pointer:[&_[data-plank]]:outline-none!`}
    >
      <Body {...snapshot.data} />
    </section>
  );
}
