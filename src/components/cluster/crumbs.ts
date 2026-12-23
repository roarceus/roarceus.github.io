import type { Selection } from '@/lib/commands/types';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { $liveSnapshot } from '@/lib/state/game';
import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';
import { onDesk } from '@/lib/utils/screen';

/** One crumb: a step back is a link that runs its command; the last one is where you are. */
export interface Crumb {
  label: string;
  run?: string;
}

const HOME: Crumb = { label: 'sohan-cluster', run: 'kubectl cluster-info' };

/** A pod's crumbs: its node (a link that describes it, when it has one), then the pod. */
function podCrumbs(slug: string, snapshot: ClusterSnapshot | undefined): Crumb[] {
  const node = snapshot?.projects.find((project) => project.slug === slug)?.node;
  return [
    HOME,
    ...(node === undefined ? [] : [{ label: node, run: `kubectl describe node ${node}` }]),
    { label: `pod/${slug}` },
  ];
}

/**
 * The header's crumbs (#305), as in the concept: inside a pod the pod, else a skill filter, else what is
 * selected. Nothing at home, or for the contact form. No namespace: nodes are cluster-scoped (#260).
 */
export function crumbsFor(
  selection: Selection | undefined,
  pod: string | undefined,
  filter: string | undefined,
  snapshot: ClusterSnapshot | undefined,
): Crumb[] {
  if (pod !== undefined) return podCrumbs(pod, snapshot);
  if (filter !== undefined) return [HOME, { label: `skill=${filter}` }];
  if (selection === undefined || selection.kind === 'home' || selection.kind === 'contact') return [];
  if (selection.kind === 'pod') return podCrumbs(selection.name, snapshot);
  return [HOME, { label: selection.name }];
}

/** The crumbs as the concept draws them: underlined buttons, ` / ` between, the last one bold. */
function draw(nav: HTMLElement, crumbs: Crumb[], inside: boolean): void {
  const doc = nav.ownerDocument;
  const parts: Node[] = [];
  crumbs.forEach((crumb, index) => {
    if (index > 0) {
      const slash = doc.createElement('span');
      slash.setAttribute('aria-hidden', 'true');
      slash.textContent = '/';
      parts.push(slash);
    }
    if (crumb.run === undefined) {
      const here = doc.createElement('b');
      here.textContent = crumb.label;
      parts.push(here);
      return;
    }
    const link = doc.createElement('button');
    link.type = 'button';
    link.textContent = crumb.label;
    link.dataset.run = crumb.run;
    link.dataset.cursor = 'astern';
    // Crumbs are navigation: they leave a pod the terminal is in (#259).
    link.dataset.leave = '';
    parts.push(link);
  });
  if (inside) {
    const exit = doc.createElement('button');
    exit.type = 'button';
    exit.textContent = 'exit';
    exit.dataset.leavePod = '';
    exit.dataset.cursor = 'astern';
    parts.push(exit);
  }
  nav.replaceChildren(...parts);
}

/**
 * Keeps the header's crumbs in step with the stores (#305): at home the tagline and `Open to work`
 * show (`[data-intro]`), else the crumbs (`[data-crumbs]`). A focused crumb that goes hands focus to my
 * name. Phones have no crumbs, so their Leave button (`[data-leave-pod]` outside the crumbs) shows inside a
 * pod. Returns a function that stops it.
 */
export function startCrumbs(root: Element): () => void {
  const nav = root.querySelector<HTMLElement>('[data-crumbs]');
  const intro = root.querySelector<HTMLElement>('[data-intro]');
  const render = () => {
    const pod = $insidePod.get();
    const crumbs = crumbsFor($selection.get(), pod, $sceneFilter.get()?.skill, $liveSnapshot.get());
    for (const leave of root.querySelectorAll<HTMLElement>('[data-leave-pod]')) {
      if (!nav?.contains(leave)) leave.hidden = pod === undefined;
    }
    if (pod !== undefined)
      for (const name of root.querySelectorAll('[data-crumb-pod]')) name.textContent = pod;
    if (!nav) return;
    const active = root.ownerDocument.activeElement;
    // A crumb that stays keeps focus: the same command, as React would keep its button.
    const focused = active instanceof HTMLElement && nav.contains(active) ? active : undefined;
    const kept = focused?.dataset.run ?? (focused?.dataset.leavePod === undefined ? undefined : 'exit');
    draw(nav, crumbs, pod !== undefined);
    nav.hidden = crumbs.length === 0;
    // Desk only: phones never show the crumbs, so `Open to work` stays and the header keeps its height (#305).
    if (intro) intro.hidden = crumbs.length > 0 && onDesk();
    if (!focused) return;
    const same = [...nav.querySelectorAll<HTMLElement>('button')].find(
      (button) =>
        (button.dataset.run ?? (button.dataset.leavePod === undefined ? undefined : 'exit')) === kept,
    );
    (same ?? root.querySelector<HTMLElement>('h1'))?.focus();
  };
  const stops = [$selection, $insidePod, $sceneFilter, $liveSnapshot].map((store) => store.listen(render));
  render();
  return () => {
    for (const stop of stops) stop();
  };
}
