import { componentDelay, nodeDelay, podDelay, rise } from '@/lib/scene/boot';
import type { SceneLayout } from '@/lib/scene/layout';

import type { SceneObjects } from './build';
import type { Object3D, Vector3 } from 'three';

/**
 * The boot's rise (SPEC §9, inventory §7): each object grows from flat to its own size, the control plane
 * first, then the components, the nodes, and the pods and markers. `lib/scene/boot.ts` has the timings.
 */
export interface Rise {
  /** Sizes every object for boot time `t`, in seconds. */
  apply: (t: number) => void;
}

export function riseScene(
  objects: Pick<SceneObjects, 'controlPlane' | 'components' | 'nodes' | 'pods' | 'markers'>,
  layout: Pick<SceneLayout, 'nodes'>,
): Rise {
  const parts: { object: Object3D; size: Vector3; delay: number }[] = [];
  const add = (object: Object3D | undefined, delay: number) => {
    if (object) parts.push({ object, size: object.scale.clone(), delay });
  };
  add(objects.controlPlane, 0);
  [...objects.components.values()].forEach((mesh, i) => {
    add(mesh, componentDelay(i));
  });
  layout.nodes.forEach((node, i) => {
    add(objects.nodes.get(node.name), nodeDelay(i));
  });
  for (const [slug, mesh] of objects.pods) add(mesh, podDelay(slug));
  for (const [key, mesh] of objects.markers) add(mesh, podDelay(key.slice(key.indexOf(':') + 1)));

  return {
    apply: (t) => {
      for (const { object, size, delay } of parts) object.scale.copy(size).multiplyScalar(rise(t, delay));
    },
  };
}
