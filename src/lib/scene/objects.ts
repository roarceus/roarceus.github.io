import { counted } from '@/lib/utils/plural';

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
  /** What `name` leaves out, read after it in the keyboard list (its name starts with what it shows). */
  detail: string | undefined;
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
    // My booth (#344).
    case 'service':
      return `kubectl describe svc ${id}`;
    case 'certificate':
    case 'achievement':
      return `kubectl describe ${kind} ${id}`;
    default:
      return undefined;
  }
}

const object = (key: string, label: string, name: string, detail?: string): SceneObject => ({
  key,
  command: objectCommand(key) ?? '',
  label,
  name,
  detail,
});

/** Every object in the map's order: nodes, control plane components, markers, pods. */
export function sceneObjects(layout: SceneLayout): readonly SceneObject[] {
  return [
    ...layout.nodes.map((node) => {
      const pods = layout.pods.filter((pod) => pod.node === node.name).length;
      const detail = `${node.cordoned ? 'cordoned, ' : ''}${counted(pods, 'pod')}`;
      return object(`node:${node.name}`, `node ${node.name}, ${detail}`, `node/${node.name}`, detail);
    }),
    // The lighthouse island is a node too (#309): its pods are its components.
    object(
      'node:control-plane',
      `node control-plane, ${counted(layout.controlPlane.components.length, 'pod')}`,
      'node/control-plane',
      counted(layout.controlPlane.components.length, 'pod'),
    ),
    ...layout.controlPlane.components.map(({ name }) =>
      object(
        `component:${name}`,
        `control plane component ${short(name)}`,
        `pod/${short(name)}`,
        'control plane component',
      ),
    ),
    ...layout.markers.map(({ kind, id }) => {
      // The map's link holds the text it shows (`CKA issued`), so its name does too (WCAG 2.5.3).
      const text = layout.labels.find((label) => label.id === `${kind}/${id}`)?.text ?? id;
      return object(`${kind}:${id}`, `${kind} ${text}`, `${kind}/${id}`);
    }),
    ...layout.pods.map((pod) => {
      const detail = `${pod.phase}, ${pod.node === undefined ? 'unscheduled' : `on ${pod.node}`}`;
      return object(`pod:${pod.slug}`, `pod ${pod.slug}, ${detail}`, `pod/${pod.slug}`, detail);
    }),
  ];
}
