import { Vector3 } from 'three';

import type { Clock } from '@/lib/scene/motion';

/** The camera glide's length (design doc stage-4 §9): long enough to follow, short enough not to wait. */
export const GLIDE_MS = 900;

export interface View {
  position: Vector3;
  target: Vector3;
}

/**
 * Glides the camera from one view to another on the motion clock (4c): `apply` gets each frame's
 * position and target, over `duration` ms. Reduced motion cuts straight to the end. Returns a cancel that leaves the
 * camera where it is (a drag or a newer glide takes over).
 */
export function glideCamera(
  clock: Clock,
  from: View,
  to: View,
  apply: (position: Vector3, target: Vector3) => void,
  duration = GLIDE_MS,
): () => void {
  const position = new Vector3();
  const target = new Vector3();
  return clock.add({
    duration,
    apply: (k) => {
      // The last frame lands exactly on the new view (a lerp at 1 can be off in the last digit).
      position.copy(from.position).lerp(to.position, k);
      target.copy(from.target).lerp(to.target, k);
      if (k === 1) {
        position.copy(to.position);
        target.copy(to.target);
      }
      apply(position, target);
    },
  });
}
