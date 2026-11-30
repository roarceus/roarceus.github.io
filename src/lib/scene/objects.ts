import type { SceneLayout } from './layout';

/**
 * The cluster's clickable objects (design doc stage-4 §6, §12): one list, so the 2D map's links, the 3D
 * scene's picking, and its keyboard list run the same commands and read the same labels. Keys are
 * `kind:id`, like the map's `data-object`.
 */

export interface SceneObject {
  key: string;
  /** The command a click or Enter runs. */
  command: string;
  /** The accessible name, as the 2D map reads it. */
  label: string;
  /** Short and kubectl-like, for the keyboard list's visible text. */
  name: string;
}

/** Control plane pods drop the suffix in labels: `kube-apiserver`, not `kube-apiserver-control-plane`. */
const short = (name: string) => name.replace(/-control-plane$/, '');

/** The command for an object key, or undefined for anything that isn't an object. */
export function objectCommand(key: string): string | undefined {
  const at = key.indexOf(':');
  const kind = key.slice(0, at);
  const id = key.slice(at + 1);
  if (at < 0 || id === '') return undefined;
  switch (kind) {
    case 'node':
      return `kubectl describe node ${id}`;
    case 'pod':
      return `kubectl describe pod ${id}`;
    case 'component':
      return `kubectl describe pod ${id} -n kube-system`;
    case 'certificate':
    case 'achievement':
      return `kubectl describe ${kind} ${id}`;
    default:
      return undefined;
  }
}

const object = (key: string, label: string, name: string): SceneObject => ({
  key,
  command: objectCommand(key) ?? '',
  label,
  name,
});

/** Every object in the map's order: nodes, control plane components, markers, pods. */
export function sceneObjects(layout: SceneLayout): readonly SceneObject[] {
  return [
    ...layout.nodes.map((node) => {
      const pods = layout.pods.filter((pod) => pod.node === node.name).length;
      const cordoned = node.cordoned ? 'cordoned, ' : '';
      return object(
        `node:${node.name}`,
        `node ${node.name}, ${cordoned}${String(pods)} pods`,
        `node/${node.name}`,
      );
    }),
    ...layout.controlPlane.components.map(({ name }) =>
      object(`component:${name}`, `control plane component ${short(name)}`, `pod/${short(name)}`),
    ),
    ...layout.markers.map(({ kind, id }) => object(`${kind}:${id}`, `${kind} ${id}`, `${kind}/${id}`)),
    ...layout.pods.map((pod) => {
      const where = pod.node === undefined ? 'unscheduled' : `on ${pod.node}`;
      return object(`pod:${pod.slug}`, `pod ${pod.slug}, ${pod.phase}, ${where}`, `pod/${pod.slug}`);
    }),
  ];
}
