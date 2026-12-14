import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

/**
 * The projects as deployments (#261): `get deploy`, `describe deploy`, and the container's image. Only
 * originals with a node are deployments, as `rollout` and `scale` say (design §4); clones are replicas.
 */

type Project = ClusterSnapshot['projects'][number];

/** Phases the game holds a pod down in (ADR 0011): READY 0/1, as the concept prints in CrashLoopBackOff. */
export const NOT_READY: ReadonlySet<PodPhase> = new Set<PodPhase>([
  'ContainerCreating',
  'Terminating',
  'CrashLoopBackOff',
]);

interface Deployment {
  project: Project;
  /** Every replica that exists, Terminating ones included until they're gone (UP-TO-DATE, design §9). */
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
