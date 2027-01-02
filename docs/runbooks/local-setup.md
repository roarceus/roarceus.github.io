# Runbook: local setup

## Prerequisites

- **Node**, in the version in `.nvmrc`. With fnm: `fnm install` in the repo's folder, and load fnm in your
  shell profile (PowerShell: `fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression`).
- **pnpm**, in the version in `package.json` (`packageManager`): `npm i -g pnpm@<version>` (Node 26 has no corepack).
- Git with SSH access to the repo.

`engine-strict` is on, so the wrong Node or pnpm version fails `pnpm install` on purpose.

## First run

```sh
git clone git@github.com:roarceus/roarceus.github.io.git
cd roarceus.github.io
pnpm install          # also installs the Husky git hooks
pnpm dev              # http://localhost:4321
```

For e2e tests, install browsers once: `pnpm exec playwright install chromium firefox webkit`.

## Everyday commands

| Task                   | Command                                              |
| ---------------------- | ---------------------------------------------------- |
| Most of what CI checks | `pnpm check`                                         |
| Unit tests (watch)     | `pnpm test:watch`                                    |
| E2E on one engine      | `pnpm build && pnpm test:e2e --project="chromium-*"` |
| Lighthouse budgets     | `pnpm build && pnpm lhci`                            |
| Build as a PR preview  | `BASE_PATH=/pr-preview/pr-0/ pnpm build`             |

## Every script

`pnpm check` runs the format check, lint, typecheck, knip, depcruise, tests with coverage, and the build.
CI also runs the browser tests, Lighthouse, `pnpm audit`, the CSP check, the JavaScript budgets
([how to run them](../../.github/CLAUDE.md)), the link check, and dependency review.

| Script                                               | What it does                                                                                                     |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`, `pnpm build`, `pnpm preview`             | Dev server, static build into `dist/`, serve `dist/`                                                             |
| `pnpm typecheck`                                     | `astro check` (TypeScript and Astro files)                                                                       |
| `pnpm lint`, `pnpm lint:fix`                         | ESLint                                                                                                           |
| `pnpm format`, `pnpm format:check`                   | Prettier                                                                                                         |
| `pnpm knip`                                          | Unused files, exports, and dependencies                                                                          |
| `pnpm depcruise`                                     | Dependency direction, and no cycles                                                                              |
| `pnpm test`, `pnpm test:watch`, `pnpm test:coverage` | Unit tests (Vitest); coverage has thresholds                                                                     |
| `pnpm test:e2e`                                      | Playwright and axe on the built site; `@dashboard` specs need a `fixtures` build (below) and `--grep @dashboard` |
| `pnpm test:smoke`                                    | Checks a live URL: `SMOKE_BASE_URL=https://sohanpatil.dev/ pnpm test:smoke`                                      |
| `pnpm test:visual`                                   | Nothing here: the pictures are for Linux, in CI ([runbook](updating-visual-baselines.md))                        |
| `pnpm lhci`                                          | Lighthouse CI on `dist/` with the mobile budgets                                                                 |
| `pnpm og`                                            | Share cards and the repo's social image ([when to run it](share-image.md))                                       |
| `pnpm harbor`                                        | The pictures of the harbor; needs a GPU ([when to run it](share-image.md))                                       |

## Feature flags

Build-time flags live in `src/config/features.ts`, and production builds use their defaults. Unfinished
features go behind a new flag, off in production. Turn one on for a local build with
`PUBLIC_ENABLED_FLAGS=fixtures pnpm build` (PowerShell: `$env:PUBLIC_ENABLED_FLAGS='fixtures'; pnpm build`). The
variable can only turn flags on, and an unknown name fails the build. One flag exists today: `fixtures`, the
test-only pages and the `window.__game` hook the `@dashboard` e2e uses.

## Windows notes

- **Git Bash rewrites `BASE_PATH=/...` into a Windows path.** Use
  `MSYS2_ENV_CONV_EXCL=BASE_PATH BASE_PATH=/pr-preview/pr-0/ pnpm build`, or PowerShell:
  `$env:BASE_PATH='/pr-preview/pr-0/'; pnpm build`.
- **Git hooks run `pnpm`**, so GUI git clients need Node 26 and pnpm on their PATH.
- **npm registry:** the repo's `.npmrc` pins `https://registry.npmjs.org/`. If your global `~/.npmrc` uses
  `http://`, other projects still fetch over plain HTTP; switch it to `https://`.
- Line endings are LF everywhere (`.gitattributes`); don't override with `core.autocrlf=true`.

## Troubleshooting

- **Type-aware lint errors about `import.meta.env` on a fresh clone:** `src/env.d.ts` references
  `astro/client`; make sure it's still there. `pnpm build` or `pnpm exec astro sync` also generates `.astro/`.
- **Commit rejected by commitlint:** check the type and scope against `.github/commit-convention.json`, a
  lowercase subject, a header ≤ 72 chars, and body lines ≤ 100.
