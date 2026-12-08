import { resolveFlags } from '@/lib/utils/flags';

/**
 * Build-time feature flags (SPEC §10b, design doc §4.8). Unfinished features ship behind a flag that
 * stays `false` in production until approved; remove the flag once the feature is stable. Production
 * builds are these defaults: release builds never set `PUBLIC_ENABLED_FLAGS`, which can only turn more
 * flags on (CI's dashboard build adds `fixtures`). The Stage 4 cluster flags were approved for v0.5.0 and
 * default to `true` (ADR 0009) until Stage 5 removes them.
 */
export const defaultFeatures = {
  /** The cluster dashboard on `/` (Stage 2 shell, live from v0.5.0). */
  clusterDashboard: true,
  /**
   * Test-only pages under /fixtures/ (a code block for the CSP check, ADR 0004). On in CI's dashboard
   * build only, never in previews or releases.
   */
  fixtures: false,
  /**
   * The 3D cluster scene (stage-4 Task 6, ADR 0006): a lazy chunk on screens from 900px wide with
   * WebGL2; everyone else keeps the 2D map.
   */
  cluster3d: true,
  /**
   * The concept's boot (SPEC §9, #105): the 3D scene rises while the terminal watches the nodes come up,
   * once per session.
   */
  bootSequence: true,
  /** `exec` and the pod interior (Stage 4, #106 and #107). */
  podInterior: true,
  /** Chaos mode (Stage 6): off until it ships and I approve it. */
  chaosMode: false,
} as const satisfies Record<string, boolean>;

export type FeatureFlag = keyof typeof defaultFeatures;

const features: Readonly<Record<FeatureFlag, boolean>> = resolveFlags(
  defaultFeatures,
  import.meta.env.PUBLIC_ENABLED_FLAGS,
);

export function isEnabled(
  flag: FeatureFlag,
  flags: Readonly<Record<FeatureFlag, boolean>> = features,
): boolean {
  return flags[flag];
}
