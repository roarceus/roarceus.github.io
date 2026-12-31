# Runbook: updating visual baselines

CI's `visual` job compares four pages with pictures of how they should look: the plain view, a project page, the 404
page, and the flat map, each on a phone and a desk (`tests/visual/pages.spec.ts`). The 3D harbor has none, since each
graphics card draws it a little differently.

The pictures are in `tests/visual/__screenshots__/<project>/`. They're drawn on **Linux in CI**, never on Windows or
macOS, which draw letters differently, so `pnpm test:visual` skips them on my computer.

## When the job fails

1. Download `playwright-report-visual` from the run and open `playwright-report/index.html`: it shows the old picture, the
   new one, and what differs.
2. **Didn't mean it?** It's a bug. Fix it.
3. **Meant it?** The job also drew every page as it is now. Take those pictures, look at them, and commit them in the
   same PR as the change:

   ```sh
   gh run download <run id> -n visual-baselines -D tests/visual/__screenshots__
   ```

4. Show before and after in the PR.

A change to the words of the plain view, a project page, or the content they show changes their pictures too.

## Rules

- An intentional change updates its pictures **in the same PR**.
- Never update a picture to silence a difference you can't explain.
- A new page's pictures come the same way: the job fails without them, and draws them.
