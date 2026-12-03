import { useStore } from '@nanostores/react';
import { lazy, Suspense, useRef } from 'react';

import { ResultView } from '@/components/terminal/ResultView';
import { RunLink } from '@/components/terminal/RunLink';
import { focusRing, type Status } from '@/components/ui/recipes';
import { StatusPill } from '@/components/ui/StatusPill';
import { useDesk, useHydrated, usePhone } from '@/components/ui/useDesk';
import { usePager } from '@/components/ui/usePager';
import { panelView, type PanelPod, type PanelView } from '@/lib/commands/panel';
import type { PodPhase } from '@/lib/content/cluster';
import { echoOf } from '@/lib/parser/parse';
import { $panel } from '@/lib/state/panel';
import { $snapshot } from '@/lib/state/snapshot-loader';
import { $terminal } from '@/lib/state/terminal';

// Its own chunk: only `kubectl apply -f contact.yaml` loads it (ADR 0005, design doc §5.5).
const ContactManifest = lazy(() =>
  import('./ContactManifest').then((module) => ({ default: module.ContactManifest })),
);

/**
 * The detail panel island (design doc stage-3 §5.5). The server renders `initial` (the about view,
 * `cluster-info`, #143), so no-JS and first paint are unchanged; after hydration it follows `$panel`: a `describe`,
 * a list (`get nodes`, `top skills`, ...), a clicked name, and the map. On phones it is the bottom sheet's content, so it shows the latest
 * terminal result once a command runs. On the one-screen layout it never scrolls: long details page.
 * `apply -f contact.yaml` swaps the details for the contact manifest form.
 */

interface Props {
  /** The about view (nothing selected), built on the server by `panelView`. */
  initial: PanelView;
  base: string;
}

const PHASE: Record<PodPhase, Status> = { Running: 'running', Pending: 'pending', Completed: 'completed' };
const eyebrow = 'font-mono text-sm font-normal text-text-muted';
// The concept's panel type (inventory §3), from the `--fs-*` tokens.
const listEyebrow = 'font-mono text-panel text-text-muted';
const listTitle = 'font-sans text-panel-title font-semibold text-balance text-text';
// A row's command: 44px tall where the panel scrolls (tablets, phones), 24px on the desk (WCAG 2.5.8).
const rowLink = `link inline-flex min-h-11 items-center text-left desk:min-h-6 ${focusRing}`;
const rowClass = 'flex items-baseline justify-between gap-2.5 font-mono text-panel';
// The concept's pager button: 12px, 32px drawn, a 44px hit area (`::after` 7px out, past the 1px border).
const pagerButton = `relative inline-flex min-h-8 cursor-pointer items-center justify-center rounded-md border border-border-strong px-2.5 py-1 font-mono text-panel text-text hover:border-accent-soft hover:text-accent-soft after:absolute after:inset-x-0 after:-inset-y-1.75 after:content-[''] ${focusRing}`;

/** A pod's phase color, as the concept's `.st-<phase>`. */
const PHASE_TONE: Record<PodPhase, string> = {
  Running: 'text-status-running',
  Pending: 'text-status-pending',
  Completed: 'text-status-completed',
};

function Tags({ items, label }: { items: readonly string[]; label: string }) {
  return (
    <ul role="list" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className="rounded-full bg-surface-2 px-2.5 py-0.5 font-mono text-xs text-text-muted">
          {item}
        </li>
      ))}
    </ul>
  );
}

/** An outside link's text: where it goes when that's clear, else plain "Details". */
function linkLabel(href: string): string {
  try {
    return new URL(href).hostname === 'github.com' ? 'Source on GitHub' : 'Details';
  } catch {
    return 'Details';
  }
}

/** The eyebrow (the command, without `kubectl`) and the title every list view starts with. */
const listHead = (run: string, title: string) => [
  <p key="eyebrow" className={listEyebrow}>
    {run.replace(/^kubectl /, '')}
  </p>,
  <h2 key="title" className={listTitle}>
    {title}
  </h2>,
];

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

/** The list views (inventory §3), one block per row so the pager breaks between rows. */
function listBlocks(view: PanelView, base: string) {
  switch (view.kind) {
    case 'experience':
      return [
        ...listHead(view.run, 'Experience and education'),
        ...view.entries.map((entry) => (
          <div key={`${entry.node}-${entry.start}-${entry.title}`} className="flex flex-col">
            <div className={rowClass}>
              <RunLink
                run={`kubectl describe node ${entry.node}`}
                base={base}
                source="link"
                className={rowLink}
              >
                {entry.title}
              </RunLink>
              <span className="shrink-0 text-text-muted">{entry.start}</span>
            </div>
            <p className={listEyebrow}>{entry.cordoned ? `${entry.org}, cordoned` : entry.org}</p>
          </div>
        )),
      ];
    case 'projects':
      return [...listHead(view.run, 'Projects'), ...view.pods.map((pod) => podRow(pod, base))];
    case 'skills':
      return [
        ...listHead(view.run, 'Skills'),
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
                  className="block h-full bg-accent"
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
        <dl key="kv" className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-panel">
          {(
            [
              ['Category', view.category],
              ['Level', view.level],
              ['Used in', view.usedIn],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-text-muted">{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>,
        ...view.pods.map((pod) => podRow(pod, base)),
      ];
    case 'certificates':
      return [
        ...listHead(view.run, 'Certifications'),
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
        ...listHead(view.run, 'Achievements'),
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

/** One block per child, so the pager can break between them. */
function viewBlocks(view: PanelView, base: string) {
  const list = listBlocks(view, base);
  if (list) return list;
  const runLink = `link inline-flex min-h-11 items-center ${focusRing}`;
  if (view.kind === 'about') {
    const { profile } = view;
    const fact = 'flex min-h-11 flex-wrap items-center justify-between gap-x-3';
    return [
      <h2 key="head" className={eyebrow}>
        cluster-info
      </h2>,
      <div key="title" className="flex flex-col gap-1">
        <h3 className="text-xl font-semibold text-text">{profile.name}</h3>
        <p className="text-text-muted">{`${profile.title}, ${profile.location}`}</p>
      </div>,
      <p key="tagline" className="text-text-muted">
        {profile.tagline}
      </p>,
      // A list of facts, the way kubectl prints `Name: value` pairs; each count runs its list.
      <ul key="facts" role="list" aria-label="Cluster status" className="flex flex-col font-mono text-sm">
        <li className={fact}>
          <span className="text-text-muted">Status</span>
          {profile.openToWork ? <StatusPill status="running" label="Open to work" /> : 'Not looking'}
        </li>
        <li className={fact}>
          <span className="text-text-muted">Nodes</span>
          <RunLink run="kubectl get nodes" base={base} source="link" className={runLink}>
            {view.nodes}
          </RunLink>
        </li>
        <li className={fact}>
          <span className="text-text-muted">Pods</span>
          <RunLink run="kubectl get pods -n projects" base={base} source="link" className={runLink}>
            {view.pods}
          </RunLink>
        </li>
      </ul>,
      <p key="hint" className="text-sm text-text-muted">
        Nodes are places I worked and studied. Pods are projects. Click one to see what I did there.
      </p>,
    ];
  }
  if (view.kind === 'node') {
    return [
      <h2 key="head" className={eyebrow}>{`describe node/${view.name}`}</h2>,
      ...view.roles.flatMap((role) => [
        <div key={`${role.title}-head`} className="flex flex-col gap-1">
          <h3 className="text-xl font-semibold text-text">
            {role.title}, <span className="text-text-muted">{role.org}</span>
          </h3>
          <p className="font-mono text-sm text-text-muted">{role.range}</p>
        </div>,
        <p key={`${role.title}-summary`} className="text-text-muted">
          {role.summary}
        </p>,
        ...(role.highlights.length > 0
          ? [
              <ul
                key={`${role.title}-highlights`}
                role="list"
                aria-label={`Highlights at ${role.org}`}
                className="flex list-disc flex-col gap-1 pl-5 text-text-muted"
              >
                {role.highlights.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>,
            ]
          : []),
        <Tags key={`${role.title}-tech`} items={role.tech} label={`Tech used at ${role.org}`} />,
      ]),
      ...(view.pods.length > 0
        ? [
            <h3 key="pods" className={eyebrow}>
              pods
            </h3>,
            <ul key="pod-list" role="list" aria-label={`Pods on ${view.name}`} className="flex flex-col">
              {view.pods.map((pod) => (
                <li key={pod.slug} className="flex flex-wrap items-center justify-between gap-x-2">
                  <RunLink
                    run={`kubectl describe pod ${pod.slug}`}
                    base={base}
                    source="link"
                    className={`${runLink} font-mono text-sm`}
                  >
                    {pod.slug}
                  </RunLink>
                  <StatusPill status={PHASE[pod.phase]} />
                </li>
              ))}
            </ul>,
          ]
        : []),
      <p key="all" className="font-mono text-sm">
        <RunLink run="kubectl get experience" base={base} source="link" className={runLink}>
          All experience
        </RunLink>
      </p>,
    ];
  }
  const allLink = (run: string, label: string) => (
    <p key="all" className="font-mono text-sm">
      <RunLink run={run} base={base} source="link" className={runLink}>
        {label}
      </RunLink>
    </p>
  );
  if (view.kind === 'component') {
    return [
      <h2 key="head" className={eyebrow}>{`describe pod/${view.name} -n kube-system`}</h2>,
      <div key="title" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-xl font-semibold text-text">{view.title}</h3>
        <StatusPill status="running" />
      </div>,
      <Tags key="labels" items={view.labels} label={`Labels on ${view.title}`} />,
      <p key="description" className="text-text-muted">
        {view.description}
      </p>,
      allLink('kubectl get pods -n kube-system', 'All components'),
    ];
  }
  if (view.kind === 'certificate') {
    return [
      <h2 key="head" className={eyebrow}>{`describe certificate/${view.name}`}</h2>,
      <div key="title" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-xl font-semibold text-text">{view.title}</h3>
        <StatusPill status={view.status} />
      </div>,
      <p key="issuer" className="font-mono text-sm text-text-muted">
        {view.date === undefined ? view.issuer : `${view.issuer}, ${view.date}`}
      </p>,
      allLink('kubectl get certificates', 'All certificates'),
    ];
  }
  if (view.kind === 'achievement') {
    return [
      <h2 key="head" className={eyebrow}>{`describe achievement/${view.name}`}</h2>,
      <h3 key="title" className="text-xl font-semibold text-text">
        {view.title}
        {view.org !== undefined && (
          <>
            , <span className="text-text-muted">{view.org}</span>
          </>
        )}
      </h3>,
      <p key="where" className="flex flex-wrap items-center gap-x-3 font-mono text-sm text-text-muted">
        <span>{view.date}</span>
        {view.node !== undefined && (
          <RunLink run={`kubectl describe node ${view.node}`} base={base} source="link" className={runLink}>
            {`node/${view.node}`}
          </RunLink>
        )}
      </p>,
      <p key="summary" className="text-text-muted">
        {view.summary}
      </p>,
      ...(view.link === undefined
        ? []
        : [
            <p key="link" className="font-mono text-sm">
              <a href={view.link} target="_blank" rel="noopener noreferrer" className={runLink}>
                {linkLabel(view.link)}
              </a>
            </p>,
          ]),
      allLink('kubectl get achievements', 'All achievements'),
    ];
  }
  if (view.kind !== 'pod') return [];
  return [
    <h2 key="head" className={eyebrow}>{`describe pod/${view.name}`}</h2>,
    <div key="title" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h3 className="text-xl font-semibold text-text">{view.title}</h3>
      <StatusPill status={PHASE[view.phase]} />
    </div>,
    <p key="summary" className="text-text-muted">
      {view.summary}
    </p>,
    <p key="where" className="flex flex-wrap items-center gap-x-3 font-mono text-sm text-text-muted">
      {view.range !== undefined && <span>{view.range}</span>}
      {view.node === undefined ? (
        <span>node: none (unscheduled)</span>
      ) : (
        <RunLink run={`kubectl describe node ${view.node}`} base={base} source="link" className={runLink}>
          {`node/${view.node}`}
        </RunLink>
      )}
    </p>,
    <Tags key="tech" items={view.tech} label={`Tech used in ${view.title}`} />,
    ...(view.links.length > 0
      ? [
          <p key="links" className="flex flex-wrap gap-x-4 font-mono text-sm">
            {view.links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={runLink}
              >
                {link.label}
              </a>
            ))}
          </p>,
        ]
      : []),
  ];
}

export function DetailPanel({ initial, base }: Props) {
  const panel = useStore($panel);
  const { data } = useStore($snapshot, { keys: ['data'] });
  const { entries } = useStore($terminal, { keys: ['entries'] });
  const desk = useDesk();
  const phone = usePhone();
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Until hydrated, exactly the server view: a deep link may already have run in the terminal island.
  const hydrated = useHydrated();
  const target = panel?.target;
  const contact = hydrated && target?.kind === 'contact';
  const live = hydrated && target && data ? panelView(data, target) : undefined;
  const selected = live ?? initial;
  // Phones: the sheet is where output goes, so once a command runs (not the entry shown with the
  // page) it shows that result; a describe or a list (`get nodes`) shows its view instead.
  const last = entries.at(-1);
  const shown =
    last !== undefined &&
    last.source !== 'page' &&
    last.result.kind !== 'detail' &&
    last.id !== panel?.id &&
    // `cluster-info` shows the about view itself, not its lines.
    !(last.result.kind === 'lines' && last.result.about);
  const result = hydrated && phone && shown ? last : undefined;
  const key = result ? `run-${String(result.id)}` : contact ? 'contact' : selected.run;
  const pager = usePager(boxRef, contentRef, desk, key);

  return (
    // Paging keys on the focusable panel, the way the arrow keys scroll a scroll box.
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions
    <section
      aria-label="Details"
      // Takes focus so Space and Page Up/Down page it on the one-screen layout (WCAG 2.1.1).
      // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
      tabIndex={0}
      onKeyDown={pager.onKeyDown}
      onFocus={pager.onFocus}
      className={`relative flex flex-col gap-3 rounded-lg border border-border bg-surface-1 p-4 sm:p-5 desk:min-h-0 desk:flex-1 desk:gap-0 desk:rounded-none desk:border-0 desk:p-0 ${focusRing} desk:focus-visible:-outline-offset-2`}
    >
      {/* The concept's page padding (16px 18px) sits outside the paged box, so every page gets it. */}
      <div className="desk:flex desk:min-h-0 desk:flex-1 desk:flex-col desk:px-4.5 desk:py-4">
        <div ref={boxRef} data-testid="panel-pages" className="desk:min-h-0 desk:flex-1 desk:overflow-hidden">
          <div ref={contentRef} className={`flex flex-col gap-2.5 ${contact ? 'desk:h-full' : ''}`}>
            {result ? (
              <>
                <p className="font-mono text-sm break-all text-text">{`$ ${echoOf(result.input)}`}</p>
                {/* Wide tables scroll sideways inside the sheet, never the page (SPEC §4). */}
                <div
                  role="region"
                  aria-label="Command output"
                  // A scrolling region takes keyboard focus so arrow keys can scroll it (WCAG 2.1.1).
                  // eslint-disable-next-line jsx-a11y-x/no-noninteractive-tabindex
                  tabIndex={0}
                  className={`overflow-x-auto rounded-md ${focusRing}`}
                >
                  <ResultView result={result.result} base={base} />
                </div>
              </>
            ) : contact ? (
              <Suspense
                fallback={<p className="font-mono text-sm text-text-muted">Loading contact.yaml...</p>}
              >
                <ContactManifest email={data?.profile.links.email} />
              </Suspense>
            ) : (
              viewBlocks(selected, base)
            )}
          </div>
        </div>
      </div>
      {/* The concept's pager: only with two or more pages, and never paged away itself. */}
      {desk && pager.pages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-border py-2 font-mono text-panel text-text-muted desk:px-3">
          <button type="button" onClick={pager.previous} className={pagerButton}>
            Previous
          </button>
          <p className="tabular-nums">{`${String(pager.page + 1)} / ${String(pager.pages)}`}</p>
          <button type="button" onClick={pager.next} className={pagerButton}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}
