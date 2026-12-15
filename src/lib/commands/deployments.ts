import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * The projects as deployments (#261): `get deploy`, `describe deploy`, and the container's image. Only
 * originals with a node are deployments, as `rollout` and `scale` say (design §4); clones are replicas.
 */

type Project = ClusterSnapshot['projects'][number];

/** Phases a pod isn't up in: Pending (#280), and the game's (ADR 0011), as the concept prints in CrashLoopBackOff. */
export const NOT_READY: ReadonlySet<PodPhase> = new Set<PodPhase>([
  'Pending',
  'ContainerCreating',
  'Terminating',
  'CrashLoopBackOff',
]);

interface Deployment {
  project: Project;
  /**
   * Every replica asked for (UP-TO-DATE, design §9): Terminating ones until they're gone, and those
   * waiting for room (#280).
   */
  replicas: number;
  /** The replicas that are up (READY and AVAILABLE). */
  ready: number;
}

/** Each deployment, read from the live snapshot as kubectl reads a cluster in flight. */
export function deployments(snapshot: ClusterSnapshot): Deployment[] {
  return snapshot.projects
    .filter((project) => project.cloneOf === undefined && project.node !== undefined)
    .map((project) => {
      const pods = snapshot.projects.filter(
        (pod) => pod.slug === project.slug || pod.cloneOf === project.slug,
      );
      return {
        project,
        replicas: pods.length,
        ready: pods.filter((pod) => !NOT_READY.has(pod.phase)).length,
      };
    });
}

/** The container image: `<slug>:latest` while it runs, else the year it ended (or started). */
export function imageOf({ slug, phase, end, start }: Project): string {
  const tag = (phase === 'Running' ? undefined : (end ?? start)?.slice(0, 4)) ?? 'latest';
  return `${slug}:${tag}`;
}
