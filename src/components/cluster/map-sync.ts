import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import {
  cloneSlots,
  stacks,
  waitingOn,
  waitingText,
  type ClonePlace,
  type ClonePlaces,
} from '@/lib/scene/clones';
import { $breakable } from '@/lib/state/controls';
import { $game, $liveSnapshot } from '@/lib/state/game';
import { $panel, pickedPart } from '@/lib/state/panel';
import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { counted } from '@/lib/utils/plural';

/**
 * Keeps the 2D map in step with the stores (design doc stage-4 §5): marks the selected object, dims
 * the pods a skill filter leaves out, and swaps the cluster for the pod's room while the terminal is
 * inside one, and shows the game (#238): each pod's phase and size, and clones on their node's free slots.
 * Clicks need no code here; every object is an `a[data-run]` that
 * the page's delegated listener runs. Returns a function that stops it.
 */

const objects = (root: Element) => [...root.querySelectorAll<SVGElement | HTMLElement>('[data-object]')];

/**
 * Nothing selected (the about panel) clears every mark, and the ship stays where it is (#386). A link's `data-berth` is
 * the way from its home to that island (#313); what has none is at the lighthouse, so the ship goes home. Each trip changes `data-trip`, which starts the fade again.
 */
function select(root: Element, key: string | undefined): void {
  let port: string | undefined;
  for (const el of objects(root)) {
    const on = el.dataset.object === key;
    el.toggleAttribute('data-selected', on);
    if (on) {
      el.setAttribute('aria-current', 'true');
      port = el.dataset.berth ?? '';
    } else el.removeAttribute('aria-current');
  }
  const ship = root.querySelector<HTMLElement>('[data-ship]');
  if (!ship || port === undefined || ship.style.translate === port) return;
  ship.style.translate = port;
  ship.dataset.trip = ship.dataset.trip === '1' ? '2' : '1';
}

function filter(root: Element, skill: string | undefined): void {
  if (skill === undefined) root.removeAttribute('data-filter');
  else root.setAttribute('data-filter', skill);
  // The line under the crumbs names the filter, in 2D and 3D; on phones it's a button that clears it.
  for (const label of root.closest('section')?.querySelectorAll<HTMLElement>('[data-map-filter]') ?? []) {
    const name = label.querySelector('[data-map-filter-skill]');
    if (name) name.textContent = skill ?? '';
    label.hidden = skill === undefined;
  }
  for (const el of objects(root)) {
    const skills = el.dataset.skills;
    el.toggleAttribute(
      'data-dimmed',
      skill !== undefined && skills !== undefined && !skills.split('|').includes(skill),
    );
  }
}

/**
 * Inside a pod the map shows its room (#190): one template per map, whose `data-t` lists
 * `attribute:value` pairs (`text` sets the text) with `%` for the slug. The tiles link where the pod
 * does. The room has its own view (`data-view`), so it fills the box. On leaving, the cluster's view
 * comes back and a tile's focus goes to the pod, which stays selected.
 */
function room(root: Element, slug: string | undefined, left: string | undefined): void {
  const box = root.querySelector<HTMLElement>('[data-room]');
  const pod = root.querySelector<HTMLElement>(`[data-object="pod:${slug ?? left ?? ''}"]`);
  root.toggleAttribute('data-inside', slug !== undefined);
  if (!box) return;
  const view = (slug === undefined ? (root as HTMLElement) : box).dataset.view;
  if (view) root.setAttribute('viewBox', view);
  if (slug === undefined) {
    if (box.contains(document.activeElement)) pod?.focus();
    return;
  }
  if (pod?.dataset.phase) box.dataset.phase = pod.dataset.phase;
  else delete box.dataset.phase;
  for (const el of [box, ...box.querySelectorAll<HTMLElement>('[data-t]')]) {
    for (const pair of el.dataset.t?.split('|') ?? []) {
      const at = pair.indexOf(':');
      const value = pair.slice(at + 1).replaceAll('%', slug);
      if (pair.startsWith('text:')) el.textContent = value;
      else el.setAttribute(pair.slice(0, at), value);
    }
    const href = pod?.getAttribute('href');
    if (href && el.tagName.toLowerCase() === 'a') el.setAttribute('href', href);
  }
}

const PHASES: readonly PodPhase[] = [
  'Running',
  'Pending',
  'Completed',
  'ContainerCreating',
  'Terminating',
  'CrashLoopBackOff',
];
const podsOf = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-object^="pod:"]')];
const point = (value: string | undefined) => value?.split(',').map(Number) ?? [];

/** The pod's phase in its `data-phase` and in its link's name (the color is never the only sign). */
function phase(el: HTMLElement, next: PodPhase): void {
  const was = PHASES.find((name) => name.toLowerCase() === el.dataset.phase);
  el.dataset.phase = next.toLowerCase();
  const label = el.getAttribute('aria-label');
  if (was && was !== next && label) {
    el.setAttribute('aria-label', label.replace(new RegExp(`, ${was}(?=,|$)`), `, ${next}`));
  }
}

/**
 * Moves a clone's link to its place: its node's free slot (the node's `data-slots`, in the map's units),
 * or while it waits for room its spot on the node's barge (`data-waiting`, #280). Its name says where.
 */
function moveClone(root: Element, clone: HTMLElement, { node, slot, waiting }: ClonePlace): boolean {
  const home = root.querySelector<HTMLElement>(`[data-object="node:${node}"]`);
  const spots = waiting ? home?.dataset.waiting : home?.dataset.slots;
  const [fx = 0, fy = 0] = point(clone.dataset.at);
  const [tx, ty] = point(spots?.split(' ')[slot]);
  if (tx === undefined || ty === undefined) return false;
  clone.setAttribute('transform', `translate(${String(tx - fx)} ${String(ty - fy)})`);
  const label = clone.getAttribute('aria-label');
  if (label) {
    clone.setAttribute(
      'aria-label',
      label.replace(/, (on [^,]+|unscheduled)$/, waiting ? ', unscheduled' : `, on ${node}`),
    );
  }
  return true;
}

/**
 * A clone is a copy of its pod's link under its own name. On the ground it goes after its pod and the clones
 * before it, so tab order follows the cluster's list; one on a pod or on a barge goes last, to show over them.
 */
function addClone(root: Element, slug: string, place: ClonePlace, over: boolean): boolean {
  const { cloneOf } = place;
  const pod = root.querySelector<HTMLElement>(`[data-object="pod:${cloneOf}"]`);
  if (!pod) return false;
  const clone = pod.cloneNode(true) as HTMLElement;
  // Only the pod's own name changes, never a tech or node name that holds the same letters. The href
  // stays: a clone has no plain-view entry, so without JavaScript it links to its pod's.
  clone.dataset.object = `pod:${slug}`;
  const run = clone.dataset.run;
  if (run?.endsWith(` ${cloneOf}`)) clone.dataset.run = `${run.slice(0, -cloneOf.length)}${slug}`;
  const label = clone.getAttribute('aria-label');
  if (label) clone.setAttribute('aria-label', label.replace(`pod ${cloneOf}`, `pod ${slug}`));
  const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (text.textContent === cloneOf) text.textContent = slug;
  }
  clone.removeAttribute('data-selected');
  clone.removeAttribute('aria-current');
  clone.dataset.clone = '';
  if (!moveClone(root, clone, place)) return false;
  const mine = (key = '') => key === `pod:${cloneOf}` || /^-r\d+$/.test(key.slice(`pod:${cloneOf}`.length));
  const all = podsOf(root);
  const last = over
    ? all.at(-1)
    : all.findLast((el) => el.dataset.object?.startsWith(`pod:${cloneOf}`) && mine(el.dataset.object));
  (last ?? pod).after(clone);
  return true;
}

/**
 * Phases, sizes, and clones as the game has them, with the clones' slots from the last time (`places`,
 * updated here) so a clone never moves; returns whether the clones changed.
 */
function play(root: Element, live: ClusterSnapshot, places: ClonePlaces): boolean {
  const slots = cloneSlots(live, places);
  const on = stacks(live, slots);
  const sizes = $game.get().pods;
  let changed = false;
  for (const el of podsOf(root)) {
    const slug = el.dataset.object?.slice('pod:'.length) ?? '';
    if (el.hasAttribute('data-clone') && !slots.has(slug)) {
      el.remove();
      changed = true;
    }
  }
  for (const [slug, place] of slots) {
    const drawn = root.querySelector<HTMLElement>(`[data-object="pod:${slug}"]`);
    if (drawn) moveClone(root, drawn, place);
    else changed = addClone(root, slug, place, place.waiting || on.has(slug)) || changed;
  }
  const queues = waitingOn(live);
  for (const barge of root.querySelectorAll<HTMLElement>('[data-barge]')) {
    const count = queues.get(barge.dataset.barge ?? '');
    barge.toggleAttribute('data-open', count !== undefined);
    const name = barge.querySelector('[data-waiting-label]');
    if (name) name.textContent = count === undefined ? '' : waitingText(count);
  }
  for (const { name, pods } of live.nodes) {
    const node = root.querySelector(`[data-object="node:${name}"]`);
    const count = node?.querySelector('[data-pods]');
    if (!node || !count) continue;
    count.textContent = `Ready, ${counted(pods.length, 'pod')}`;
    node.setAttribute('aria-label', `node ${name}, ${count.textContent}`);
  }
  const phases = new Map(live.projects.map((project) => [project.slug, project.phase]));
  for (const el of podsOf(root)) {
    const slug = el.dataset.object?.slice('pod:'.length) ?? '';
    const next = phases.get(slug);
    if (next) phase(el, next);
    const size = sizes[slug]?.size;
    if (size === undefined || size === 1) el.style.removeProperty('--size');
    else el.style.setProperty('--size', String(size));
    // One on top comes down as the one under it shrinks (#306).
    const under = on.get(slug);
    const left = under === undefined ? 1 : (sizes[under]?.size ?? 1);
    el.toggleAttribute('data-top', under !== undefined);
    if (left === 1) el.style.removeProperty('--under');
    else el.style.setProperty('--under', String(left));
  }
  // Only the clones drawn keep their slot: one that had nowhere to go gets a free one next time.
  places.clear();
  for (const [slug, place] of slots) {
    if (root.querySelector(`[data-object="pod:${slug}"]`)) places.set(slug, place);
  }
  // Inside a pod, the room takes the pod's color (#190), so it follows the game too.
  const box = root.querySelector<HTMLElement>('[data-room]');
  const inside = $insidePod.get();
  const shown = inside && root.querySelector<HTMLElement>(`[data-object="pod:${inside}"]`)?.dataset.phase;
  if (box && shown) box.dataset.phase = shown;
  return changed;
}

/**
 * Labels keep one on-screen size however large the map draws: `--u` is scene units per CSS pixel, and
 * the label styles multiply their pixel sizes by it. Drawn small, a pod's room has no space for the names in its
 * labels, nor the islands for their second lines. Runs on each resize and each change of view.
 */
const labelSizer = (root: Element) => () => {
  if (!(root instanceof SVGSVGElement)) return;
  const { width, height } = root.viewBox.baseVal;
  const scale = Math.min(root.clientWidth / width, root.clientHeight / height);
  if (scale > 0) root.style.setProperty('--u', String(1 / scale));
  root.toggleAttribute('data-tight', scale < (root.hasAttribute('data-inside') ? 30 : 4.6));
};

/** How long the plunger stays down, in ms: as long as in 3D. */
const DOWN_MS = 3400;

/** The plunger (#367) goes down as it's pressed, and up again by itself; its link breaks the pod. Returns its stop. */
function pressable(link: HTMLElement | null): () => void {
  if (!link) return () => undefined;
  let timer = 0;
  /** What its bubble says, and its name with it (FlatPlunger.astro). */
  const say = (words: string) => {
    link.dataset.down = words;
  };
  const press = (event: MouseEvent) => {
    // That opens another tab.
    if (event.ctrlKey || event.metaKey) return;
    say($breakable.get() ? 'told' : 'none');
    clearTimeout(timer);
    timer = window.setTimeout(say, DOWN_MS, 'warns');
  };
  link.addEventListener('click', press);
  return () => {
    clearTimeout(timer);
    link.removeEventListener('click', press);
  };
}

export function startMapSync(root: Element): () => void {
  const selected = () => {
    const selection = $selection.get();
    return selection && `${selection.kind}:${selection.name}`;
  };
  const stopSelection = $selection.subscribe(() => {
    select(root, selected());
  });
  const stopFilter = $sceneFilter.subscribe((value) => {
    filter(root, value?.skill);
  });
  // New clones take the marks the other pods have.
  const places: ClonePlaces = new Map();
  const stopGame = $liveSnapshot.subscribe((live) => {
    if (live && play(root, live, places)) {
      select(root, selected());
      filter(root, $sceneFilter.get()?.skill);
    }
  });
  const stopPlunger = pressable(root.querySelector('[data-object="plunger"]'));
  const size = labelSizer(root);
  let last: string | undefined;
  const stopRoom = $insidePod.subscribe((slug) => {
    room(root, slug, last);
    last = slug;
    size();
  });
  const stopPicked = $panel.subscribe((panel) => {
    const part = pickedPart(panel?.target);
    for (const tile of root.querySelectorAll<HTMLElement>('[data-part]')) {
      tile.toggleAttribute('data-picked', tile.dataset.part === part);
    }
  });
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(size);
  observer?.observe(root);
  return () => {
    stopSelection();
    stopFilter();
    stopGame();
    stopPlunger();
    stopRoom();
    stopPicked();
    observer?.disconnect();
  };
}
