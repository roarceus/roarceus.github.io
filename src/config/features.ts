import { resolveFlags } from '@/lib/utils/flags';

/**
 * Build-time feature flags (SPEC §10b, design doc §4.8). Unfinished features ship behind a flag that
 * stays `false` in production until approved; remove the flag once the feature is stable. Production
 * builds are these defaults: release builds never set `PUBLIC_ENABLED_FLAGS`, which can only turn more
 * flags on (CI's dashboard build adds `fixtures`). The Stage 4 cluster flags were removed in Stage 5
 * once the dashboard had shipped (ADR 0009).
 */
export const defaultFeatures = {
  /**
   * Test-only pages under /fixtures/ (a code block for the CSP check, ADR 0004). On in CI's dashboard
   * build only, never in previews or releases.
   */
  fixtures: false,
  /** Chaos mode (Stage 6): off until it ships and I approve it. */
  chaosMode: false,
  /** GoatCounter page views and command events (Stage 6, design §8): off until I approve it. */
  analytics: false,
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
