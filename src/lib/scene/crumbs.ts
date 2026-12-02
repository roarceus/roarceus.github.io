import type { Selection } from '@/lib/commands/types';

import { objectCommand } from './objects';

import type { SceneLayout } from './layout';

/**
 * The 3D scene's breadcrumbs (stage-4 design doc §9): where the selection sits, from the cluster down,
 * each part a command. The cluster part also takes the camera home.
 */

export interface Crumb {
  text: string;
  command: string;
  /** Also resets the camera to the home view. */
  home?: true;
}

/** The cluster: the about panel (`cluster-info`), as in the concept. */
const ROOT: Crumb = { text: 'sohan-cluster', command: 'kubectl cluster-info', home: true };

const node = (name: string): Crumb => ({ text: name, command: `kubectl describe node ${name}` });

const leaf = (key: string, text: string): Crumb => ({ text, command: objectCommand(key) ?? '' });

export function crumbs(
  selection: Selection | undefined,
  layout: Pick<SceneLayout, 'pods' | 'markers'>,
): Crumb[] {
  if (!selection) return [ROOT];
  const { kind, name } = selection;
  switch (kind) {
    case 'node':
      return [ROOT, node(name)];
    case 'pod': {
      const on = layout.pods.find((pod) => pod.slug === name)?.node;
      return [ROOT, ...(on === undefined ? [] : [node(on)]), leaf(`pod:${name}`, `pod/${name}`)];
    }
    case 'component':
      return [
        ROOT,
        { text: 'kube-system', command: 'kubectl get pods -n kube-system' },
        leaf(`component:${name}`, `pod/${name.replace(/-control-plane$/, '')}`),
      ];
    case 'certificate':
    case 'achievement': {
      const on = layout.markers.find((marker) => marker.kind === kind && marker.id === name)?.node;
      return [ROOT, ...(on === undefined ? [] : [node(on)]), leaf(`${kind}:${name}`, `${kind}/${name}`)];
    }
    default:
      return [ROOT];
  }
}
