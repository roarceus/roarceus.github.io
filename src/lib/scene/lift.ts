/**
 * How long a crane takes to lift a container in or out (stage-8 #308). On its own, because the game's steps
 * wait this long, and their chunk shouldn't load the scene's tables for three numbers. `barge` is the way in from
 * the barge's deck.
 */
export const LIFT_MS = { out: 1760, in: 1750, barge: 2960 } as const;
