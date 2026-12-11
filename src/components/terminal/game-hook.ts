import { emptyGame, type GameState } from '@/lib/game/overlay';
import { seedRandom } from '@/lib/game/random';
import { $game } from '@/lib/state/game';

declare global {
  interface Window {
    /**
     * Test-only, in the `fixtures` build (stage-6 design §3): e2e sets the game's state and reads it,
     * as `__scene3d` does for the scene. Production has no hook.
     */
    __game?: {
      /** Replaces the game's state; what it leaves out is empty. */
      set: (state: Partial<GameState>) => void;
      state: () => GameState;
      /** Restarts the game's generator, so the next `chaos start` picks a known pod. */
      seed: (seed: number) => void;
    };
  }
}

/** Puts `window.__game` on the page; returns a function that takes it off. */
export function startGameHook(): () => void {
  window.__game = {
    set: (state) => {
      $game.set({ ...emptyGame(), ...state });
    },
    state: () => $game.get(),
    seed: seedRandom,
  };
  return () => {
    delete window.__game;
  };
}
