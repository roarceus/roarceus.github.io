import { $insidePod, $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

/**
 * Keeps the 2D map in step with the stores (design doc stage-4 §5): marks the selected object, dims
 * the pods a skill filter leaves out, and swaps the cluster for the pod's room while the terminal is
 * inside one. Clicks need no code here; every object is an `a[data-run]` that
 * the page's delegated listener runs. Returns a function that stops it.
 */

const objects = (root: Element) => [...root.querySelectorAll<SVGElement | HTMLElement>('[data-object]')];

/** Nothing selected (the about panel) clears every mark. */
function select(root: Element, key: string | undefined): void {
  for (const el of objects(root)) {
    const on = el.dataset.object === key;
    el.toggleAttribute('data-selected', on);
    if (on) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  }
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

/**
 * Labels keep one on-screen size however large the map draws: `--u` is scene units per CSS pixel, and
 * the label styles multiply their pixel sizes by it. Runs on each resize and each change of view.
 */
const labelSizer = (root: Element) => () => {
  if (!(root instanceof SVGSVGElement)) return;
  const { width, height } = root.viewBox.baseVal;
  const scale = Math.min(root.clientWidth / width, root.clientHeight / height);
  if (scale > 0) root.style.setProperty('--u', String(1 / scale));
};

export function startMapSync(root: Element): () => void {
  const stopSelection = $selection.subscribe((selection) => {
    select(root, selection && `${selection.kind}:${selection.name}`);
  });
  const stopFilter = $sceneFilter.subscribe((value) => {
    filter(root, value?.skill);
  });
  const size = labelSizer(root);
  let last: string | undefined;
  const stopRoom = $insidePod.subscribe((slug) => {
    room(root, slug, last);
    last = slug;
    size();
  });
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(size);
  observer?.observe(root);
  return () => {
    stopSelection();
    stopFilter();
    stopRoom();
    observer?.disconnect();
  };
}
