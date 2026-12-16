# Runbook: updating visual baselines

> **Not in use.** We have no visual regression tests. Stage 2 put them off, since fonts render differently on
> each system. We decide after Stage 8: its UI refresh would replace every baseline. Until then
> `pnpm test:visual` passes with no tests.

If we add them, these are the rules:

- Generate baselines on **Linux in CI**, never on Windows or macOS.
- An intentional UI change updates its baselines **in the same PR**, and the PR shows before and after.
- Never update a baseline to silence a diff you can't explain.

Specs go in `tests/visual/`, and baselines in `tests/visual/__screenshots__/<project>/`
(`playwright.config.ts` already points there).
