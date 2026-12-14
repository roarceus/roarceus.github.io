import { KUBE_SYSTEM, PROJECTS } from '@/lib/commands/kube-system';
import type { Selection } from '@/lib/commands/types';
import { $liveSnapshot } from '@/lib/state/game';
import { $insidePod } from '@/lib/state/scene';
import { $selection } from '@/lib/state/selection';

/**
 * The namespace the cluster line names (#260, ADR 0012): `projects`, where the pods are, or
 * `kube-system` for a control plane component. Nodes are cluster-scoped, so a node names none.
 */
const namespaceOf = (selection: Selection | undefined): string | undefined =>
  selection?.kind === 'node' ? undefined : selection?.kind === 'component' ? KUBE_SYSTEM : PROJECTS;

/**
 * The stage's corner (#107, inventory §5): `sohan-cluster namespace: projects`, or inside a pod the
 * concept's crumbs, `sohan-cluster / <node> / pod/<slug> (exec, Esc to leave)`, whose buttons run their
 * commands through the page's run links. Phones show my name there instead, so they get a Leave button.
 * Returns a function that stops it.
 */
export function startCrumbs(root: Element): () => void {
  const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
  const stopNamespace = $selection.subscribe((selection) => {
    const namespace = namespaceOf(selection);
    for (const line of all('[data-crumbs-ns]')) {
      line.hidden = namespace === undefined;
      if (namespace !== undefined) line.textContent = ` namespace: ${namespace}`;
    }
  });
  const stopPod = $insidePod.subscribe((pod) => {
    // A crumb that leaves the pod hides with its crumbs: focus stays in the corner, on the cluster line.
    const active = root.ownerDocument.activeElement;
    const focused = pod === undefined && all('[data-crumbs-pod]').some((crumbs) => crumbs.contains(active));
    for (const line of all('[data-crumbs-cluster]')) line.hidden = pod !== undefined;
    for (const crumbs of all('[data-crumbs-pod], [data-leave-pod]')) crumbs.hidden = pod === undefined;
    if (focused) all('[data-crumbs-cluster]')[0]?.focus();
    if (pod === undefined) return;
    for (const name of all('[data-crumb-pod]')) name.textContent = pod;
    const node = $liveSnapshot.get()?.projects.find((project) => project.slug === pod)?.node;
    for (const crumb of all('[data-crumb-node]')) {
      crumb.hidden = node === undefined;
      const button = crumb.querySelector('button');
      if (button && node !== undefined) {
        button.textContent = node;
        button.dataset.run = `kubectl describe node ${node}`;
      }
    }
  });
  return () => {
    stopNamespace();
    stopPod();
  };
}
