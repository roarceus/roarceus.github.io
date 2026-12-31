# CI, budgets, and deploy conventions

- **Budgets:** the limits and the reason for every raise are in `budgets.json`, today's sizes in `docs/STATUS.md`. A raise needs my yes first.
  CI can measure about 14 bytes more than this computer.
- Startup has no room: game code goes in the lazy game chunk, and nothing goes in `run.ts` or `terminal.ts` beyond the loader and
  `play`. Scene-only code stays out of both. One stray import of a scene file there costs kilobytes.
- Three.js classes that the lazy chunks use count in the scene chunk, so avoid new ones there.
- One interior loader only (`registry.ts` `interior`): Vite adds preload bytes per call site.
- The `plain/index.html` budget counts JavaScript only, so markup never moves it.
- Budgets locally: build with the flags into `--outDir dist-dashboard`, then
  `node .github/scripts/check-budgets.mjs dist dist-dashboard`.
- **Deps:** the overrides in `pnpm-workspace.yaml` each say when they can go (minimatch, domutils, css-what). An override matches a
  range, so Renovate's bump of its version leaves copies locked outside that range: check `pnpm why` after one (#399).
- The license check lets sharp's binaries through by name (`ci.yml`), so a new sharp platform package fails until it's added there.
- `lychee.toml` skips Web3Forms'
  endpoint (405) and my LeetCode profile (403): both work, but the weekly check no longer watches them.
- **Lighthouse's cold start (#413):** Chrome's first two starts on a new runner are slow, so `pnpm lhci` and the weekly check load the page
  three times first. `lhci autorun` deletes those reports as it begins.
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
