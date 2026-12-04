import { $sceneFilter } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

/**
 * Keeps the 2D map in step with the stores (design doc stage-4 §5): marks the selected object and dims
 * the pods a skill filter leaves out. Clicks need no code here; every object is an `a[data-run]` that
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
 * Labels keep one on-screen size however large the map draws: `--u` is scene units per CSS pixel, and
 * the label styles multiply their pixel sizes by it.
 */
function keepLabelSize(root: Element): () => void {
  if (!(root instanceof SVGSVGElement) || typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(() => {
    const { width, height } = root.viewBox.baseVal;
    const scale = Math.min(root.clientWidth / width, root.clientHeight / height);
    if (scale > 0) root.style.setProperty('--u', String(1 / scale));
  });
  observer.observe(root);
  return () => {
    observer.disconnect();
  };
}

export function startMapSync(root: Element): () => void {
  const stopSelection = $selection.subscribe((selection) => {
    select(root, selection && `${selection.kind}:${selection.name}`);
  });
  const stopFilter = $sceneFilter.subscribe((value) => {
    filter(root, value?.skill);
  });
  const stopLabels = keepLabelSize(root);
  return () => {
    stopSelection();
    stopFilter();
    stopLabels();
  };
}
