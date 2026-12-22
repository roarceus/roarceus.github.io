# CI, budgets, and deploy conventions

- **Budget:** with the folding cards (#304): island 36407 (limit now 40048), startup 106272, scene 160068 (limit
  now 161092; ask before 180000). Before that, with the accessibility fixes (#264): island 35813, startup 105690, scene 159545. At the sign-off (#231): island 33466, startup 103331, plain/index.html 3553 (re-baselined
  to 3908 for the page view). Island 36120 (re-baselined in #228 for the badges); startup 110628 (measured 101195,
  startup was re-baselined: calling `play` brought in the sequencer; game code still goes in the lazy
  chunk, nothing in `run.ts` or `terminal.ts` beyond the loader and `play`); game chunk 4022 (measured 3656 with
  the queue, re-baselined in #280; 3290 with Self-heal, #256; before that 2578 with the easter eggs, #229; island measured 33028 with their verb names;
  GoatCounter, #230: island 33416 with its loader); 3D scene 160046 (measured
  159374 with the low-fps rule, #235; 159337 with the waiting grid, #280; 159022 with the clones, raised in #249 to measured plus 1 KB; design decision 2 allows about 3 KB in
  all, 1326 bytes of it used); 3D room 1180
  (measured 1076). Three.js classes the room uses count in the scene chunk, so it avoids new ones.
  One interior loader only (`registry.ts` `interior`): Vite adds preload bytes per call site. Scene-only
  code stays out of `run.ts` and `terminal.ts`.
- The `plain/index.html` budget counts JavaScript only, so markup never moves it.
- Budgets locally: build with the flags into `--outDir dist-dashboard`, then
  `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
- **Deps:** the minimatch override only matches `<11.0.1`, so Renovate's security PRs don't move copies
  locked at 11.x. The domutils override (GHSA-42h4-gpjh-8xhf) goes once svgo takes css-select 7.
- `lychee.toml` skips Web3Forms'
  endpoint (405) and my LeetCode profile (403): both work, but the weekly check no longer watches them.
- **Lighthouse (#286):** Lighthouse keeps the best of three runs for layout shift, so one lucky run hides a real one.
- CI's machines have no GPU, so Lighthouse there measures `/` with the 2D map, never the 3D scene. With a GPU,
  fresh profiles make some runs score under 90 (`docs/audits/performance.md`, #265).
- A check that opens production opts out of GoatCounter: `?count=off`, or the stored key as
  `playwright.smoke.config.ts` does (#265).
- lhci software graphics: `--settings.chromeFlags="--use-angle=swiftshader --enable-unsafe-swiftshader"`.
- **Domain switch (#282):** merging doesn't deploy: only a release puts `public/CNAME` and the new URLs on
  `gh-pages`. A rollback to a tag without `public/CNAME` keeps the domain: the pinned deploy action (v4.9.0,
  `src/git.ts`) leaves `CNAME` alone when the build has none. GoatCounter counts only on `site.url`'s origin,
  so v0.7.0 on the new domain counts nothing. `.dev` is HTTPS only in browsers, so the site can't be
  opened there until GitHub issues the certificate. The preview action names the `github.io` address unless
  `pages-base-url` is set, and the preview smoke test fails if that address redirects.
  Setup, checks, and what to do if it breaks: `docs/runbooks/custom-domain.md`.
- Release smoke checks out the deployed tag (ADR 0009).
- Some runners on image ubuntu26/20261207.23 have an empty `ubuntu.sources`, so browser installs fail
  (actions/runner-images#15501, #236). #237 restores it in every workflow until upstream is fixed.
  If CI fails at "Install firefox" with a 403 from Microsoft's apt repo, re-run the failed job (#289).
