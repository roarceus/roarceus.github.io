import { useStore } from '@nanostores/react';
import { atom } from 'nanostores';
import { useEffect, useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';

import { ResultView } from '@/components/terminal/ResultView';
import { FromContext, RunLink } from '@/components/terminal/RunLink';
import { TONE } from '@/components/terminal/tones';
import { letGo } from '@/components/ui/let-go';
import { button, focusRing } from '@/components/ui/recipes';
import { useDesk, useHydrated } from '@/components/ui/useDesk';
import { usePager } from '@/components/ui/usePager';
import { emptyListText, panelView, type PanelKv, type PanelPod, type PanelView } from '@/lib/commands/panel';
import type { InteriorBlock } from '@/lib/commands/types';
import type { PodPhase } from '@/lib/content/cluster';
import { explored } from '@/lib/game/badges';
import { echoOf } from '@/lib/parser/parse';
import { $liveSnapshot } from '@/lib/state/game';
import { $panel, $panelOpen, closePanel, hideDetails, type Step } from '@/lib/state/panel';
import { $progress } from '@/lib/state/progress';
import { $insidePod, $intro, $sceneMode } from '@/lib/state/scene';
import { $terminal, $terminalOpen } from '@/lib/state/terminal';
import { url } from '@/lib/utils/url';

import { useWindowFocus } from './useWindowFocus';

import type { ContactManifest as ContactManifestForm } from './ContactManifest';

// Its own chunk: only `kubectl apply -f contact.yaml` loads it (ADR 0005, design doc §5.5). Not
// `React.lazy`: Suspense shows a loaded component on a timer (its fallback throttle), and WebKit fired
// that timer seconds late on a busy page (#197). A store update renders the form as soon as it loads.
let ContactManifest: typeof ContactManifestForm | undefined;
const $contactForm = atom<'loading' | 'loaded' | 'failed'>('loading');
let loadingForm: Promise<void> | undefined;

/** Loads the form once. A failed load (offline, or a deploy since) tries again on the next open. */
function loadContactForm(): void {
  if (loadingForm) return;
  if ($contactForm.get() === 'failed') $contactForm.set('loading');
  loadingForm = import('./ContactManifest').then(
    (module) => {
      ContactManifest = module.ContactManifest;
      $contactForm.set('loaded');
    },
    () => {
      loadingForm = undefined;
      $contactForm.set('failed');
    },
  );
}

/**
 * The detail panel island (design doc stage-3 §5.5). The server renders `initial` (the about view,
 * `cluster-info`, #143), so no-JS and first paint are unchanged; after hydration it follows `$panel`: a `describe`,
 * a list (`get nodes`, `top skills`, ...), a clicked name, and the map. It never scrolls: long details page.
 * On phones it is a window over the map (ADR 0008), closed until something runs. There is no terminal there,
 * so it shows the results that have no view of their own too.
 * `apply -f contact.yaml` swaps the details for the contact manifest form.
 */

interface Props {
  /** The about view (nothing selected), built on the server by `panelView`. */
  initial: PanelView;
  base: string;
}

// The concept's panel type (inventory §3), from the `--fs-*` tokens.
// The concept's `font:` shorthand resets line-height to normal for eyebrows and kv rows.
const listEyebrow = 'font-mono text-panel leading-[normal] text-text-muted';
const listTitle = 'font-sans text-panel-title font-semibold text-balance text-text';
// A row's command: 44px tall on phones, 24px on the desk (WCAG 2.5.8).
const rowLink = `link inline-flex min-h-11 items-center text-left desk:min-h-6 ${focusRing}`;
const rowClass = 'flex items-baseline justify-between gap-2.5 font-mono text-panel';
// The concept's pager button: 12px, 32px drawn, a 44px hit area (`::after` 7px out, past the 1px border).
const pagerButton = `relative inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-md border border-border-strong px-2.5 py-1 font-mono text-panel text-text hover:border-accent-soft hover:text-accent-soft after:absolute after:inset-x-0 after:-inset-y-1.75 after:content-[''] ${focusRing}`;

// `Show details` and `Hide`, over the scene and on the card.
const foldButton = `${button('secondary', 'concept')} bg-(--card) phone:hidden print:hidden`;

/** A pod's phase color, as the concept's `.st-<phase>`, and an event type's. */
const PHASE_TONE: Record<PodPhase | 'Normal' | 'Warning', string> = {
  Normal: 'text-status-running',
  Running: 'text-status-running',
  Pending: 'text-status-pending',
  Completed: 'text-status-completed',
  ContainerCreating: 'text-status-pending',
  Terminating: 'text-status-failed',
  CrashLoopBackOff: 'text-status-failed',
  Warning: 'text-status-failed',
};

// A skill chip (the concept's `.chip`): drawn 11px, inside a 44px hit area that drops to 24px on the desk.
const chipLink = `group inline-flex min-h-11 items-center desk:min-h-6 ${focusRing}`;
const chipFace =
  'rounded-md border border-border-strong bg-surface-2 px-2 py-0.5 font-mono text-label text-text group-hover:border-cfg group-hover:text-cfg';
const prose = 'text-prose text-text-muted';

/** The concept's `kv` (a `dl`): muted keys; values as text, or outside links in a new tab. */
function Kv({ rows }: { rows: PanelKv[] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-0.5 font-mono text-panel leading-[normal]">
      {rows.map((row) => (
        <div key={row.key} className="contents">
          <dt className="text-text-muted">{row.key}</dt>
          <dd className="flex min-w-0 flex-wrap gap-x-3 break-words">
            {'links' in row
              ? row.links.map((link) => (
                  <a
                    key={link.href}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={rowLink}
                  >
                    {link.label}
                  </a>
                ))
              : row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The lists whose rows open something else: what a row opens leads back here (#380). */
const LIST_TITLES = {
  experience: 'Experience and education',
  projects: 'Projects',
  skills: 'Skills',
  certificates: 'Certifications',
  achievements: 'Achievements',
};

/** The list this view is, or undefined when it's one thing: a skill lists its projects. */
const listName = (view: PanelView): string | undefined =>
  view.kind === 'skill' ? view.title : (LIST_TITLES as Partial<Record<string, string>>)[view.kind];

/**
 * The way back to the list this came from (#380), above the head, on the page the visitor left. 24px tall on the desk;
 * on phones 36px, with a 44px hit area that reaches down over the eyebrow, since the box clips above it.
 */
function BackLink({ trail, base }: { trail: Step[]; base: string }) {
  const step = trail.at(-1);
  if (!step) return null;
  return (
    <FromContext value={() => ({ trail: trail.slice(0, -1), page: step.page })}>
      <RunLink
        run={step.run}
        base={base}
        source="link"
        cursor="astern"
        className={`link relative mb-1 flex min-h-6 w-fit items-center font-mono text-panel phone:mb-0 phone:min-h-9 phone:after:absolute phone:after:inset-x-0 phone:after:top-0 phone:after:-bottom-2 phone:after:content-[''] ${focusRing}`}
      >
        <span aria-hidden="true">‹&nbsp;</span>
        <span className="sr-only">Back to </span>
        {step.label}
      </RunLink>
    </FromContext>
  );
}

/** The eyebrow (the command, without `kubectl`) and the title every view starts with. */
const listHead = (run: string, title: string) => [
  // One block: the concept sets the title right under its eyebrow, without the panel's gap.
  <div key="head">
    <p className={listEyebrow}>{run.replace(/^kubectl /, '')}</p>
    <h2 className={listTitle}>{title}</h2>
  </div>,
];

/** The concept's `.yaml`: each line's key in the accent, its value plain. A manifest's lines are unique. */
function Yaml({ text }: { text: string }) {
  return (
    <pre className="m-0 font-mono text-panel leading-[1.65] whitespace-pre-wrap text-text">
      {text.split('\n').map((line) => {
        const [, key = line, value = ''] = /^(\s*[^:]+:)(.*)$/.exec(line) ?? [];
        return (
          <span key={line} className="block">
            <span className="text-accent-soft">{key}</span>
            {value}
          </span>
        );
      })}
    </pre>
  );
}

/** A block of an interior view (inventory §5). */
function interiorBlock(block: InteriorBlock, index: number, base: string) {
  switch (block.kind) {
    case 'kv':
      return <Kv key={index} rows={block.rows} />;
    case 'prose':
      return (
        <p key={index} className={block.rule ? `${prose} border-l-2 border-sec pl-2.5` : prose}>
          {block.text}
        </p>
      );
    case 'yaml':
      return <Yaml key={index} text={block.text} />;
    case 'eyebrow':
      return (
        <p key={index} className={listEyebrow}>
          {block.text}
        </p>
      );
    case 'runs':
      return (
        // 10px between wrapped rows: each concept button's hit area reaches 5px past it.
        <div key={index} className="flex flex-wrap gap-x-1.5 gap-y-2.5">
          {block.items.map((item) => (
            <RunLink
              key={item.run}
              run={item.run}
              base={base}
              source="link"
              leave={block.leave === true}
              className={block.chips ? chipLink : button(block.primary ? 'primary' : 'secondary', 'concept')}
            >
              {block.chips ? <span className={chipFace}>{item.label}</span> : item.label}
            </RunLink>
          ))}
        </div>
      );
    case 'port':
      return (
        <div key={index}>
          <div className={rowClass}>
            <span>{block.name} 443/TCP</span>
            <a
              href={block.href}
              target="_blank"
              rel="noopener noreferrer"
              className={button('secondary', 'concept')}
            >
              port-forward
            </a>
          </div>
          <p className={`${listEyebrow} break-all`}>{block.href}</p>
        </div>
      );
    case 'event':
      return (
        <div key={index} className="font-mono text-panel">
          <span className="text-text-muted">{block.when}</span>{' '}
          <span className={PHASE_TONE[block.type]}>{block.type}</span> {block.reason}
          <p className={prose}>{block.message}</p>
        </div>
      );
    default:
      return null;
  }
}

function podRow(pod: PanelPod, base: string) {
  return (
    <div key={pod.slug} className={rowClass}>
      <RunLink run={`kubectl describe pod ${pod.slug}`} base={base} source="link" className={rowLink}>
        {pod.slug}
      </RunLink>
      <span className={PHASE_TONE[pod.phase]}>{pod.phase}</span>
    </div>
  );
}

/** The list views (inventory §3), with what kubectl prints under an empty one (design §3). */
function listBlocks(view: PanelView, base: string) {
  const rows = listRows(view, base);
  const empty = emptyListText(view);
  if (!rows || empty === undefined) return rows;
  return [
    ...rows,
    <p key="empty" className={listEyebrow}>
      {empty}
    </p>,
  ];
}

/** The list views' heads and rows, one block per row so the pager breaks between rows. */
function listRows(view: PanelView, base: string) {
  switch (view.kind) {
    case 'experience':
      return [
        ...listHead(view.run, LIST_TITLES[view.kind]),
        ...view.groups.flatMap(({ title, entries }) =>
          entries.map((entry, index) => (
            <div key={[title, entry.node, entry.title, entry.dates].join()}>
              {/* In its first row's block, so a page never ends with a heading alone. */}
              {index === 0 && (
                <h3 className="mt-1 mb-1.5 border-b border-border pb-1 text-sm font-semibold text-text">
                  {title}
                </h3>
              )}
              <RunLink
                run={`kubectl describe node ${entry.node}`}
                base={base}
                source="link"
                className={`${rowLink} font-mono text-panel`}
              >
                {entry.title}
              </RunLink>
              <p className={`${rowClass} text-text-muted`}>
                <span>{entry.cordoned ? `${entry.org}, cordoned` : entry.org}</span>
                <span className="shrink-0">{entry.dates}</span>
              </p>
            </div>
          )),
        ),
      ];
    case 'projects':
      return [...listHead(view.run, LIST_TITLES[view.kind]), ...view.pods.map((pod) => podRow(pod, base))];
    case 'skills':
      return [
        ...listHead(view.run, LIST_TITLES[view.kind]),
        <p key="hint" className="text-hint text-text-muted">
          Click a skill to light up every project that used it.
        </p>,
        ...view.groups.flatMap((group) => [
          <p key={group.category} className={listEyebrow}>
            {group.category}
          </p>,
          ...group.items.map((item) => (
            <RunLink
              key={`${group.category}-${item.name}`}
              run={item.run}
              base={base}
              source="link"
              className={`grid min-h-11 grid-cols-[110px_1fr_28px] items-center gap-2 font-mono text-panel text-text hover:text-accent-soft desk:min-h-6 ${focusRing}`}
            >
              <span>{item.name}</span>
              <span aria-hidden="true" className="h-2 overflow-hidden rounded-xs bg-surface-2">
                <span
                  className="block h-full bg-cfg"
                  style={{ width: `${String((item.level ?? 0) * 20)}%` }}
                />
              </span>
              <span className="text-text-muted">
                {item.level === undefined ? '' : `${String(item.level)}/5`}
              </span>
            </RunLink>
          )),
        ]),
      ];
    case 'skill':
      return [
        ...listHead(view.run, view.title),
        <Kv
          key="kv"
          rows={[
            { key: 'Category', value: view.category },
            { key: 'Level', value: view.level },
            { key: 'Used in', value: view.usedIn },
          ]}
        />,
        ...view.pods.map((pod) => podRow(pod, base)),
      ];
    case 'certificates':
      return [
        ...listHead(view.run, LIST_TITLES[view.kind]),
        ...view.items.map((cert) => (
          <div key={cert.id} className={rowClass}>
            <RunLink
              run={`kubectl describe certificate ${cert.id}`}
              base={base}
              source="link"
              className={rowLink}
            >
              {cert.name}
            </RunLink>
            <span
              className={`shrink-0 ${cert.status === 'issued' ? 'text-status-running' : 'text-status-pending'}`}
            >
              {cert.status}
            </span>
          </div>
        )),
      ];
    case 'achievements':
      return [
        ...listHead(view.run, LIST_TITLES[view.kind]),
        ...view.items.map((item) => (
          <div key={item.id} className={rowClass}>
            <RunLink
              run={`kubectl describe achievement ${item.id}`}
              base={base}
              source="link"
              className={rowLink}
            >
              {item.title}
            </RunLink>
            <span className="shrink-0 text-text-muted">{item.meta}</span>
          </div>
        )),
      ];
    case 'badges':
      return [
        ...listHead(view.run, 'Badges'),
        ...view.items.map((item) => (
          <div key={item.name}>
            <div className={rowClass}>
              <span>{item.name}</span>
              <span className={`shrink-0 ${item.unlocked ? 'text-status-running' : 'text-text-muted'}`}>
                {item.unlocked ? 'Unlocked' : 'Locked'}
              </span>
            </div>
            <p className={listEyebrow}>{item.hint}</p>
          </div>
        )),
        <p key="explored" className={listEyebrow}>
          {`cluster explored: ${String(view.explored)}%`}
        </p>,
      ];
    case 'updates':
      return [
        ...listHead(view.run, 'Updates'),
        ...view.items.map((item) => (
          <div key={`${item.date}-${item.title}`}>
            <p className={listEyebrow}>{item.date}</p>
            <p className="text-text">{item.title}</p>
          </div>
        )),
      ];
    default:
      return undefined;
  }
}

/**
 * The about view's last line (design §6.2): the explored percent and a link to `get badges`, at every
 * percent, since phones can't type it (#258). Its row is there before hydration too (undefined), so it never shifts.
 */
function ExploredLine({ percent, base }: { percent: number | undefined; base: string }) {
  return (
    <p className="flex min-h-11 items-center font-mono text-panel whitespace-pre text-text-muted desk:min-h-6">
      {percent !== undefined && `cluster explored: ${String(percent)}%`}
      {percent !== undefined && (
        <>
          {'  '}
          <RunLink run="kubectl get badges" base={base} source="link" className={rowLink}>
            get badges
          </RunLink>
        </>
      )}
    </p>
  );
}

/** Plays the turn of the lighthouse again (#362). The 2D map has none, and inside a pod there's nothing to see of it. */
function ShowAround() {
  const inside = useStore($insidePod);
  if (useStore($sceneMode).mode !== '3d' || inside) return null;
  return (
    <button
      type="button"
      data-cursor="spyglass"
      onClick={() => {
        closePanel();
        $intro.set('turn');
      }}
      className={`${button('secondary', 'concept')} self-start`}
    >
      Show me around
    </button>
  );
}

/** The object views (inventory §3), one block per child so the pager can break between them. */
function viewBlocks(view: PanelView, base: string, percent?: number) {
  const list = listBlocks(view, base);
  if (list) return list;
  // The concept's describe eyebrows name the object as `<kind>/<name>`.
  const head = (title: string) =>
    listHead(
      view.kind === 'about' || !('name' in view)
        ? view.run
        : view.kind === 'component'
          ? `describe pod/${view.name} -n kube-system`
          : `describe ${view.kind}/${view.name}`,
      title,
    );
  switch (view.kind) {
    case 'about':
      return [
        ...head(view.title),
        <p key="prose" className={prose}>
          {view.prose}
        </p>,
        <Kv key="kv" rows={view.kv} />,
        <p key="hint" className="text-hint text-text-muted">
          Nodes are places I worked and studied. Pods are projects. Click one, or step inside a pod to see its
          config, secrets, and endpoints.
        </p>,
        <ShowAround key="around" />,
        <ExploredLine key="explored" percent={percent} base={base} />,
        // `/` has no footer (#305): the privacy page stays one tap away here.
        <p key="privacy" className="font-mono text-panel">
          <a href={url('privacy/')} className={rowLink}>
            Privacy
          </a>
        </p>,
      ];
    case 'node':
      return [
        ...head(view.title),
        <Kv key="kv" rows={view.kv} />,
        ...view.entries.flatMap((entry) => [
          <div key={`${entry.title}-${entry.range}`}>
            <p className="font-semibold text-text">{entry.title}</p>
            <p className={listEyebrow}>{entry.range}</p>
          </div>,
          ...(entry.summary === undefined
            ? []
            : [
                <p key={`${entry.title}-summary`} className={prose}>
                  {entry.summary}
                </p>,
              ]),
          ...entry.highlights.map((line) => (
            <p key={`${entry.title}-${line}`} className={prose}>
              {`- ${line}`}
            </p>
          )),
        ]),
        ...(view.awards.length > 0
          ? [
              <p key="awards" className={listEyebrow}>
                awards
              </p>,
              ...view.awards.map((award) => (
                <div key={award.id} className={rowClass}>
                  <RunLink
                    run={`kubectl describe achievement ${award.id}`}
                    base={base}
                    source="link"
                    className={rowLink}
                  >
                    {award.title}
                  </RunLink>
                  <span className="shrink-0 text-text-muted">{award.date}</span>
                </div>
              )),
            ]
          : []),
        // `<none>` in the kv says there are no pods, so an empty list has no heading (as awards).
        ...(view.pods.length > 0
          ? [
              <p key="pods" className={listEyebrow}>
                pods
              </p>,
              ...view.pods.map((pod) => podRow(pod, base)),
            ]
          : []),
      ];
    case 'pod':
      return [
        ...head(view.title),
        <p key="prose" className={prose}>
          {view.prose}
        </p>,
        <Kv key="kv" rows={view.kv} />,
        <p key="labels" className={listEyebrow}>
          labels
        </p>,
        <div key="chips" className="flex flex-wrap gap-x-1.5 desk:gap-y-1.5">
          {view.skills.map((skill) => (
            <RunLink key={skill.label} run={skill.run} base={base} source="link" className={chipLink}>
              <span className={chipFace}>{skill.label}</span>
            </RunLink>
          ))}
        </div>,
        // The concept's row: Step inside, then the game's `delete pod` and `scale to 3` (Stage 6). A pod
        // with no node and a game clone have none. A wrapped row gets 10px so the 44px hit areas stay apart.
        ...(view.step === undefined
          ? []
          : [
              <div key="step" className="flex flex-wrap gap-x-1.5 gap-y-2.5">
                <RunLink run={view.step} base={base} source="link" className={button('primary', 'concept')}>
                  Step inside
                </RunLink>
                <RunLink
                  run={`kubectl delete pod ${view.name}`}
                  base={base}
                  source="link"
                  className={button('secondary', 'concept')}
                >
                  delete pod
                </RunLink>
                <RunLink
                  run={`kubectl scale deploy/${view.name} --replicas=3`}
                  base={base}
                  source="link"
                  className={button('secondary', 'concept')}
                >
                  scale to 3
                </RunLink>
              </div>,
            ]),
      ];
    case 'interior':
      return [
        ...listHead(view.run, view.title),
        ...view.blocks.map((block, index) => interiorBlock(block, index, base)),
      ];
    case 'component':
    case 'certificate':
    case 'achievement':
      return [
        ...head(view.title),
        <Kv key="kv" rows={view.kv} />,
        <p key="prose" className={prose}>
          {view.prose}
        </p>,
      ];
    default:
      return [];
  }
}

/** The view's blocks, with the way back in the first one, so the head stays clear of `Hide`. */
const withBack = ([head, ...rest]: ReactNode[], trail: Step[], base: string) => [
  <div key="top">
    <BackLink trail={trail} base={base} />
    {head}
  </div>,
  ...rest,
];

export function DetailPanel({ initial, base }: Props) {
  const panel = useStore($panel);
  const data = useStore($liveSnapshot);
  const progress = useStore($progress);
  const { entries } = useStore($terminal, { keys: ['entries'] });
  const desk = useDesk();
  const open = useStore($panelOpen);
  const terminalOpen = useStore($terminalOpen);
  const panelRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const showRef = useRef<HTMLButtonElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);
  /** The focused control of the card, `Show details` included. Kept when hiding it drops the focus. */
  const focusedRef = useRef<Element>(null);

  // Until hydrated, exactly the server view: a deep link may already have run in the terminal island.
  const hydrated = useHydrated();
  const target = panel?.target;
  const contact = hydrated && target?.kind === 'contact';
  const contactForm = useStore($contactForm);
  useEffect(() => {
    if (contact) loadContactForm();
  }, [contact, panel?.id]);
  const live = hydrated && target && data ? panelView(data, target, progress) : undefined;
  // Only once hydrated: the server can't know what this visitor explored.
  const percent = hydrated && data ? explored(new Set(progress.seen), data) : undefined;
  const selected = live ?? initial;
  // Phones: the window is where output goes, so once a command runs (not the entry shown with the
  // page) it shows that result; a describe or a list (`get nodes`) shows its view instead. A game command
  // shows its lines though it opened its pod's panel (stage-6 design §5): `chaos start` prints no others.
  const last = entries.at(-1);
  // What the contact form prints shows under its button, so it never swaps the form away. It's output like
  // any other once the window shows something else (the visitor moved on while it was sending).
  const lastRun = entries.findLast((entry) => entry.source !== 'form');
  const underForm = last?.source === 'form' && contact && (lastRun === undefined || lastRun.id === panel?.id);
  const shown =
    last !== undefined &&
    last.source !== 'page' &&
    !underForm &&
    last.result.kind !== 'detail' &&
    (last.id !== panel?.id || last.result.game !== undefined) &&
    // `cluster-info` shows the about view itself, not its lines.
    !(last.result.kind === 'lines' && last.result.about);
  const result = hydrated && !desk && shown ? last : undefined;
  // Room for `Self-heal` under it from the start, though the pod breaks a moment later (#367).
  const breaks = result?.result.game?.some((step) => 'phase' in step && step.phase === 'CrashLoopBackOff');
  // A badge's unlock line prints once, so when its output isn't on screen (phones, or a folded terminal),
  // the line goes above the view that run opened (design §6.1: a new visitor sees it once). Not in the key:
  // unfolding the terminal takes the line away, and the reader keeps their page.
  const unlocked = hydrated && !(desk && terminalOpen) && !shown && !contact ? last?.unlocked : undefined;
  const key = result ? `run-${String(result.id)}` : contact ? 'contact' : selected.run;
  // Closed in the server's HTML, and until hydration.
  const windowOpen = hydrated && open;
  /** The closed details have something to go back to: not the about view, which `Explore` has, or the form (`Contact`). */
  const back = hydrated && target !== undefined && target.kind !== 'home' && !contact;
  // The desk's card hides or shows around the focused control: focus goes to the other button of the pair.
  // Browsers drop the focus of what hid or left before this runs, and React sends no blur while it commits,
  // so `focusedRef` still holds it.
  useLayoutEffect(() => {
    const from = focusedRef.current;
    if (!desk || !from) return;
    // The ref can outlive its link (a new view took it): the visitor may be somewhere else by now.
    const active = document.activeElement;
    if (
      active &&
      active !== document.body &&
      active !== showRef.current &&
      !panelRef.current?.contains(active)
    ) {
      focusedRef.current = null;
      return;
    }
    // With nothing to go back to there's no `Show details` (#359): my name takes it, as it does on phones.
    if (!windowOpen) (showRef.current ?? document.getElementById('cluster-heading'))?.focus();
    else if (from === showRef.current) hideRef.current?.focus();
  }, [desk, windowOpen, back]);
  const pager = usePager(boxRef, contentRef, windowOpen, key, live ? panel?.page : undefined);
  const trail = live ? (panel?.trail ?? []) : [];
  const list = listName(selected);
  const from =
    list === undefined
      ? undefined
      : () => ({ trail: [...trail, { run: selected.run, label: list, page: pager.page }] });
  useWindowFocus(panelRef, { phone: hydrated && !desk, open: windowOpen, runId: lastRun?.id });
  const paging = pager.pages > 1 && (
    <>
      <button type="button" data-cursor="astern" onClick={pager.previous} className={pagerButton}>
        Previous
      </button>
      <p className="whitespace-nowrap tabular-nums">{`${String(pager.page + 1)} / ${String(pager.pages)}`}</p>
      <button type="button" data-cursor="ahead" onClick={pager.next} className={pagerButton}>
        Next
      </button>
    </>
  );
  // A contact form gets the whole height of the map, so it fits on one page on most phones.
  // On phones the window keeps the top quarter of the map free, under the header. The contact form covers the
  // header instead (`--header`, header-size.ts), so a printed error stays on the page of the button (#305).
  const height =
    contact && !result
      ? 'phone:self-stretch phone:mt-[calc(0.5rem-var(--header,0px))]'
      : 'phone:h-[min(52dvh,21.25rem,72%)] phone:self-end';

  const forgetFocus = () => {
    focusedRef.current = null;
  };
  /** `Hide` and `Show details`. Only the keyboard's focus goes on to the other one: a click's drew a ring at the next key (#385). */
  const fold = (event: MouseEvent<HTMLElement>) => {
    letGo(event);
    // Safari gives a click's focus to the card, which `letGo` doesn't know of.
    if (event.detail > 0) forgetFocus();
    $panelOpen.set(!windowOpen);
  };
  const details = (
    // Paging keys on the focusable panel, the way the arrow keys scroll a scroll box.
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions
    <section
      ref={panelRef}
      id={panelId}
      hidden={!windowOpen}
      aria-label="Details"
      data-details
      data-fold
      // Takes focus so Space and Page Up/Down page it (WCAG 2.1.1), and as the phone's window opens.
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
      tabIndex={0}
      onKeyDown={pager.onKeyDown}
      onFocus={(event) => {
        focusedRef.current = event.target;
        pager.onFocus(event);
      }}
      onBlur={forgetFocus}
      className={`relative z-sheet flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-(--card) desk:col-start-1 desk:row-start-1 phone:col-start-1 phone:row-start-1 ${focusRing} focus-visible:-outline-offset-2 print:max-h-none print:overflow-visible desk:mt-23 desk:mr-6 desk:max-h-[calc(100%-9.25rem)] desk:w-(--details) desk:self-start desk:justify-self-end phone:m-2 phone:border-border-strong phone:portrait:in-[main:has([data-heal])]:mb-13.5 ${breaks ? 'phone:portrait:mb-13.5' : ''} phone:landscape:h-auto phone:landscape:self-stretch phone:landscape:min-[30rem]:w-1/2 phone:landscape:min-[30rem]:justify-self-end ${height}`}
    >
      {!desk && (
        <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 font-mono text-panel text-text-muted print:hidden desk:hidden">
          {paging}
          <button type="button" data-cursor="shut" onClick={hideDetails} className={`${pagerButton} ml-auto`}>
            Close
          </button>
        </div>
      )}
      {hydrated && desk && (
        <div className="absolute top-2.5 right-2.5 z-sticky">
          <button
            ref={hideRef}
            type="button"
            data-cursor="shut"
            aria-expanded={windowOpen}
            aria-controls={panelId}
            onClick={fold}
            className={foldButton}
          >
            Hide
          </button>
        </div>
      )}
      {/* The concept's page padding (16px 18px) sits outside the paged box, so every page gets it. */}
      <div className="flex min-h-0 flex-1 flex-col px-4.5 py-4 phone:px-4 phone:py-3">
        <div
          ref={boxRef}
          data-testid="panel-pages"
          // Views shown from here on fade in (global.css); the server-rendered one stays still (#208).
          data-motion={hydrated || undefined}
          className="min-h-0 flex-1 overflow-hidden print:overflow-visible"
        >
          {/* Keyed so each view is a new element that fades in (global.css, #208). The box clips, so the foot
              leaves room for a last button's hit area. */}
          <div key={key} ref={contentRef} className="flex flex-col gap-2.5 pb-1.5 desk:*:first:pr-16">
            {result ? (
              <>
                <p className="font-mono text-sm break-all text-text">{`$ ${echoOf(result.input)}`}</p>
                {/* Wide tables scroll sideways inside the window, never the page (SPEC §4). Its links are
                    24px tall, with lines to match, so each is a target of its own (WCAG 2.5.8). */}
                <div
                  role="region"
                  aria-label="Command output"
                  // A scrolling region takes keyboard focus so arrow keys can scroll it (WCAG 2.1.1).
                  // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
                  tabIndex={0}
                  className={`overflow-x-auto rounded-md **:leading-6 [&_a]:py-0.75 ${focusRing}`}
                >
                  <ResultView result={result.result} base={base} />
                </div>
              </>
            ) : contact ? (
              <>
                {listHead('kubectl apply -f contact.yaml', 'Send a message')}
                {contactForm === 'loaded' && ContactManifest ? (
                  <ContactManifest email={data?.profile.links.email} />
                ) : (
                  <p className="font-mono text-panel text-text-muted">
                    {contactForm === 'failed'
                      ? 'Unable to connect to the server. Run kubectl apply -f contact.yaml again.'
                      : 'Loading contact.yaml...'}
                  </p>
                )}
              </>
            ) : (
              <>
                {unlocked && (
                  <div className="font-mono text-panel">
                    {unlocked.map((line) => (
                      <p key={line.text} className={line.tone ? TONE[line.tone] : 'text-text'}>
                        {line.text}
                      </p>
                    ))}
                  </div>
                )}
                <FromContext value={from}>
                  {withBack(viewBlocks(selected, base, percent), trail, base)}
                </FromContext>
              </>
            )}
          </div>
        </div>
      </div>
      {/* The concept's pager: only with two or more pages, and never paged away itself. */}
      {desk && paging && (
        <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2 font-mono text-panel text-text-muted">
          {paging}
        </div>
      )}
    </section>
  );

  return (
    <>
      {back && desk && (
        <button
          ref={showRef}
          type="button"
          data-show-details
          data-cursor="open"
          hidden={windowOpen}
          aria-expanded={windowOpen}
          aria-controls={panelId}
          onClick={fold}
          onFocus={(event) => {
            focusedRef.current = event.target;
          }}
          onBlur={forgetFocus}
          className={`${foldButton} z-dock col-start-1 row-start-1 mr-6 mb-3 w-29 self-end justify-self-end`}
        >
          Show details
        </button>
      )}
      {details}
    </>
  );
}
