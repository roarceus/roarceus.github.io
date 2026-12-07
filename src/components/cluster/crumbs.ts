import { $insidePod } from '@/lib/state/scene';
import { $snapshot } from '@/lib/state/snapshot-loader';

/**
 * The stage's corner (#107, inventory §5): `sohan-cluster namespace: career`, or inside a pod the
 * concept's crumbs, `sohan-cluster / <node> / pod/<slug> (exec, Esc to leave)`, whose buttons run their
 * commands through the page's run links. Phones show my name there instead, so they get a Leave button.
 * Returns a function that stops it.
 */
export function startCrumbs(root: Element): () => void {
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  return $insidePod.subscribe((pod) => {
    // A crumb that leaves the pod hides with its crumbs: focus stays in the corner, on the cluster line.
    const active = root.ownerDocument.activeElement;
    const focused = pod === undefined && all('[data-crumbs-pod]').some((crumbs) => crumbs.contains(active));
    for (const line of all('[data-crumbs-cluster]')) line.hidden = pod !== undefined;
    for (const crumbs of all('[data-crumbs-pod], [data-leave-pod]')) crumbs.hidden = pod === undefined;
    if (focused) all('[data-crumbs-cluster]')[0]?.focus();
    if (pod === undefined) return;
    for (const name of all('[data-crumb-pod]')) name.textContent = pod;
    const node = $snapshot.get().data?.projects.find((project) => project.slug === pod)?.node;
    for (const crumb of all('[data-crumb-node]')) {
      crumb.hidden = node === undefined;
      const button = crumb.querySelector('button');
      if (button && node !== undefined) {
        button.textContent = node;
        button.dataset.run = `kubectl describe node ${node}`;
      }
    }
  });
}
